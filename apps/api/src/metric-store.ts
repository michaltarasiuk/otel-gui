import type { Database } from "better-sqlite3";
import { attributeText } from "./attributes.ts";
import { addServices } from "./db.ts";
import type { KeyValueJson } from "./gen/opentelemetry/proto/common/v1/common_pb.js";
import { histogramRange, millisToNanos, NANOS_PER_MILLI } from "./histogram.ts";
import { changesOf, mergeBuckets, percentile, portion, spreadOverSteps } from "./metric-math.ts";
import type { Change, Sample } from "./metric-math.ts";
import type { MetricKind, PointRow, SeriesRow, StoredExemplar } from "./otlp-metrics.ts";

export interface MetricFilters {
  name: string;
  kind?: MetricKind;
  groupBy?: string;
  from?: number;
  to?: number;
}

export interface MetricPoint {
  time: number;
  value: number | null;
  average: number | null;
  p50: number | null;
  p95: number | null;
  p99: number | null;
}

interface StoredSeries extends Omit<SeriesRow, "isDelta"> {
  id: bigint;
  isDelta: bigint;
}

interface StoredPoint {
  seriesId: bigint;
  time: number;
  startTime: number;
  value: number | null;
  count: bigint | null;
  min: number | null;
  max: number | null;
  bounds: string;
  buckets: string;
  exemplars: string;
}

interface Series {
  group: string;
  samples: Sample[];
  changes: Change[];
}

const MAX_GROUPS = 5;
const MAX_EXEMPLARS = 300;
const MAX_MISSED_GAPS = 1.5;
const MIN_COVERED_MS = 1000;
const SERVICE_KEY = "service.name";
const POINT_COLUMNS = `
  series_id AS seriesId,
  time_unix_nano / 1000000.0 AS time,
  start_time_unix_nano / 1000000.0 AS startTime,
  value, count, min, max, bounds, buckets, exemplars`;

export function insertPoints(db: Database, projectId: string, points: PointRow[]) {
  const addSeries = db.prepare(`
    INSERT OR IGNORE INTO metric_series (
      project_id, name, kind, unit, description, is_delta, service, scope_name, scope_version,
      attributes, resource_attributes
    ) VALUES (
      @projectId, @name, @kind, @unit, @description, @isDelta, @service, @scopeName, @scopeVersion,
      @attributes, @resourceAttributes
    )
  `);
  const addPoint = db.prepare(`
    INSERT OR REPLACE INTO metric_points (
      series_id, time_unix_nano, start_time_unix_nano, value, count, min, max, bounds, buckets,
      exemplars
    )
    SELECT
      id, @timeUnixNano, @startTimeUnixNano, @value, @count, @min, @max, @bounds, @buckets,
      @exemplars
    FROM metric_series
    WHERE project_id = @projectId AND name = @name AND kind = @kind AND is_delta = @isDelta
      AND service = @service AND scope_name = @scopeName AND scope_version = @scopeVersion
      AND attributes = @attributes AND resource_attributes = @resourceAttributes
  `);
  db.transaction(() => {
    for (const point of points) {
      addSeries.run({ ...point, projectId });
      addPoint.run({ ...point, projectId });
    }
    addServices(db, projectId, points);
  })();
}

export function listMetrics(db: Database, projectId: string) {
  return db
    .prepare<
      [string],
      { name: string; kind: MetricKind; unit: string; description: string; series: bigint }
    >(
      `SELECT name, kind, unit, description, count(*) AS series
      FROM metric_series
      WHERE project_id = ?
      GROUP BY name, kind
      ORDER BY name, kind`,
    )
    .all(projectId)
    .map((metric) => ({ ...metric, series: Number(metric.series) }));
}

export function readMetric(db: Database, projectId: string, filters: MetricFilters) {
  const named = db
    .prepare<[string, string], StoredSeries>(
      `SELECT
        id, name, kind, unit, description, is_delta AS isDelta, service, scope_name AS scopeName,
        scope_version AS scopeVersion, attributes, resource_attributes AS resourceAttributes
      FROM metric_series
      WHERE project_id = ? AND name = ?`,
    )
    .all(projectId, filters.name);
  const kind = filters.kind ?? named[0]?.kind;
  const described = named.filter((series) => series.kind === kind);
  const [first] = described;
  if (!first) return null;

  const ids = JSON.stringify(described.map(({ id }) => Number(id)));
  const limits = db
    .prepare<[string], { first: bigint | null; last: bigint | null }>(
      `SELECT min(time_unix_nano) AS first, max(time_unix_nano) AS last
      FROM metric_points
      WHERE series_id IN (SELECT value FROM json_each(?))`,
    )
    .get(ids)!;
  if (limits.first === null || limits.last === null) return null;

  const rough = histogramRange(limits.first, limits.last, filters);
  const roughPoints = readPoints(db, ids, rough);
  const range = histogramRange(limits.first, limits.last, filters, usualGap(roughPoints));
  const pointsOf =
    range.from === rough.from && range.to === rough.to ? roughPoints : readPoints(db, ids, range);
  const newest = Math.min(Number(limits.last) / Number(NANOS_PER_MILLI), range.to);
  const isInRange = ({ time }: { time: number }) => time >= range.from && time < range.to;

  const series = described.map((description): Series => {
    const isDelta = description.isDelta === 1n;
    const stored = (pointsOf.get(description.id) ?? []).map(toSample);
    const samples =
      isDelta && kind === "sum"
        ? runningTotals(stored, totalBefore(db, description.id, stored[0]))
        : stored;
    const gap = usualGap(new Map([[description.id, samples]])) * MAX_MISSED_GAPS;
    const changes = changesOf(samples, isDelta);
    return {
      group: groupOf(description, filters.groupBy),
      samples: repeatInGaps(samples, range.step, gap, newest).filter(isInRange),
      changes: (isDelta ? changes : continueUntil(changes, gap, newest))
        .flatMap((change) => spreadOverSteps(change, range))
        .filter(isInRange),
    };
  });
  const oldest = series
    .flatMap(({ changes }) => changes.slice(0, 1))
    .reduce((earliest, { time }) => Math.min(earliest, time), Infinity);
  const coveredSeconds = (time: number) => {
    const covered = Math.min(time + range.step, newest) - Math.max(time, oldest);
    return Math.min(range.step, Math.max(covered, MIN_COVERED_MS)) / 1000;
  };
  const pointsFrom = {
    gauge: summarizeGauge,
    counter: summarizeRate,
    sum: summarizeTotal,
    histogram: summarizeHistogram,
  }[first.kind];
  const groups = [...Map.groupBy(series, ({ group }) => group)]
    .map(([name, members]) => ({ name, points: pointsFrom(members, range.step, coveredSeconds) }))
    .filter((group) => group.points.length > 0)
    .toSorted((a, b) => size(b.points) - size(a.points));

  return {
    ...range,
    name: first.name,
    kind: first.kind,
    unit: first.unit,
    description: first.description,
    isRate: first.kind === "counter",
    keys: groupKeys(described),
    groupCount: groups.length,
    groups: groups.slice(0, MAX_GROUPS),
    exemplars: [...pointsOf.values()]
      .flat()
      .flatMap(({ exemplars }) => JSON.parse(exemplars) as StoredExemplar[])
      .filter(isInRange)
      .toSorted((a, b) => a.time - b.time)
      .slice(-MAX_EXEMPLARS),
  };
}

function readPoints(db: Database, ids: string, { from, to }: { from: number; to: number }) {
  const points = db
    .prepare<Record<string, unknown>, StoredPoint>(
      `SELECT ${POINT_COLUMNS}
      FROM metric_points
      WHERE series_id IN (SELECT value FROM json_each(@ids))
        AND time_unix_nano < @to
        AND time_unix_nano >= coalesce(
          (
            SELECT max(earlier.time_unix_nano)
            FROM metric_points AS earlier
            WHERE earlier.series_id = metric_points.series_id AND earlier.time_unix_nano < @from
          ),
          @from
        )
      ORDER BY series_id, time_unix_nano`,
    )
    .all({ ids, from: millisToNanos(from), to: millisToNanos(to) });
  return Map.groupBy(points, ({ seriesId }) => seriesId);
}

export function deleteOldPoints(db: Database, projectId: string, maxPoints: number) {
  db.transaction(() => {
    db.prepare(`
      WITH own AS (SELECT id FROM metric_series WHERE project_id = @projectId)
      DELETE FROM metric_points
      WHERE series_id IN own AND time_unix_nano <= (
        SELECT time_unix_nano
        FROM metric_points
        WHERE series_id IN own
        ORDER BY time_unix_nano DESC
        LIMIT 1 OFFSET @maxPoints
      )
    `).run({ projectId, maxPoints });
    db.prepare(`
      DELETE FROM metric_series
      WHERE project_id = ? AND id NOT IN (SELECT series_id FROM metric_points)
    `).run(projectId);
  })();
}

function totalBefore(db: Database, seriesId: bigint, first: Sample | undefined) {
  return (
    db
      .prepare<[bigint, number], number | null>(
        `SELECT sum(value) FROM metric_points
        WHERE series_id = ? AND time_unix_nano / 1000000.0 < ?`,
      )
      .pluck()
      .get(seriesId, first?.time ?? 0) ?? 0
  );
}

function runningTotals(samples: Sample[], before: number) {
  let sum = before;
  return samples.map((sample) => ({ ...sample, value: (sum += sample.value) }));
}

function repeatInGaps(samples: Sample[], step: number, maxGap: number, newest: number) {
  return samples.flatMap((sample, i) => {
    const next = samples[i + 1];
    const firstMissing = (Math.floor(sample.time / step) + 1) * step;
    const nextStep = next === undefined ? newest : Math.floor(next.time / step) * step - 1;
    const last = Math.min(nextStep, sample.time + maxGap);
    const missing = Math.max(Math.floor((last - firstMissing) / step) + 1, 0);
    return [
      sample,
      ...Array.from({ length: missing }, (_, j) => ({ ...sample, time: firstMissing + j * step })),
    ];
  });
}

function continueUntil(changes: Change[], maxGap: number, newest: number) {
  const last = changes.at(-1);
  const missing = last === undefined ? 0 : Math.min(newest - last.time, maxGap);
  return last && missing > 0
    ? [...changes, { ...portion(last, missing / 1000), time: last.time + missing }]
    : changes;
}

function summarizeGauge(members: Series[], step: number) {
  return summarize(
    members,
    step,
    ({ samples }) => samples,
    (samples) => average(samples.flat().map(({ value }) => value)),
  );
}

function summarizeTotal(members: Series[], step: number) {
  return summarize(
    members,
    step,
    ({ samples }) => samples,
    (samples) => total(samples.map((own) => own.at(-1)?.value ?? 0)),
  );
}

function summarizeRate(members: Series[], step: number, coveredSeconds: (time: number) => number) {
  return summarize(
    members,
    step,
    ({ changes }) => changes,
    (changes, time) => total(changes.flat().map(({ value }) => value)) / coveredSeconds(time),
  );
}

function summarizeHistogram(
  members: Series[],
  step: number,
  coveredSeconds: (time: number) => number,
): MetricPoint[] {
  return bucketize(members, step, ({ changes }) => changes).flatMap(({ time, bySeries }) => {
    const changes = bySeries.flat();
    const count = total(changes.map((change) => change.count));
    if (count === 0) return [];

    const sum = total(changes.map(({ value }) => value));
    const buckets = mergeBuckets(changes);
    const lowest = extreme(
      changes.map(({ min }) => min),
      Math.min,
    );
    const highest = extreme(
      changes.map(({ max }) => max),
      Math.max,
    );
    return [
      {
        time,
        value: count / coveredSeconds(time),
        average: Number.isNaN(sum) ? null : sum / count,
        p50: percentile(buckets, 0.5, lowest, highest),
        p95: percentile(buckets, 0.95, lowest, highest),
        p99: percentile(buckets, 0.99, lowest, highest),
      },
    ];
  });
}

function summarize<Item extends { time: number }>(
  members: Series[],
  step: number,
  itemsOf: (series: Series) => Item[],
  valueOf: (bySeries: Item[][], time: number) => number,
): MetricPoint[] {
  return bucketize(members, step, itemsOf).map(({ time, bySeries }) => ({
    time,
    value: valueOf(bySeries, time),
    average: null,
    p50: null,
    p95: null,
    p99: null,
  }));
}

function bucketize<Item extends { time: number }>(
  members: Series[],
  step: number,
  itemsOf: (series: Series) => Item[],
) {
  const buckets = new Map<number, Item[][]>();
  for (const member of members) {
    const own = Map.groupBy(itemsOf(member), ({ time }) => Math.floor(time / step) * step);
    for (const [time, items] of own) {
      const bySeries = buckets.get(time);
      if (bySeries) bySeries.push(items);
      else buckets.set(time, [items]);
    }
  }
  return [...buckets]
    .map(([time, bySeries]) => ({ time, bySeries }))
    .toSorted((a, b) => a.time - b.time);
}

function toSample(point: StoredPoint): Sample {
  return {
    time: point.time,
    startTime: point.startTime,
    value: point.value ?? NaN,
    count: Number(point.count ?? 0),
    min: point.min,
    max: point.max,
    bounds: JSON.parse(point.bounds) as number[],
    counts: JSON.parse(point.buckets) as number[],
  };
}

function groupOf({ service, attributes }: StoredSeries, key: string | undefined) {
  if (key === undefined) return "";
  if (key === SERVICE_KEY) return service;
  return attributeText(JSON.parse(attributes) as KeyValueJson[], key);
}

function groupKeys(stored: StoredSeries[]) {
  const keys = stored.flatMap(({ attributes }) =>
    (JSON.parse(attributes) as KeyValueJson[]).map(({ key = "" }) => key),
  );
  return [SERVICE_KEY, ...[...new Set(keys)].toSorted()];
}

function usualGap(bySeries: Map<bigint, { time: number }[]>) {
  const gaps = [...bySeries.values()]
    .flatMap((points) => points.slice(1).map(({ time }, i) => time - points[i]!.time))
    .toSorted((a, b) => a - b);
  return Math.floor(gaps[Math.floor(gaps.length / 2)] ?? 0);
}

function size(points: MetricPoint[]) {
  return average(points.map(({ value }) => Math.abs(value ?? 0)));
}

function extreme(values: (number | null)[], pick: (a: number, b: number) => number) {
  const known = values.filter((value) => value !== null);
  return known.length < values.length ? null : known.reduce((a, b) => pick(a, b));
}

function average(values: number[]) {
  return total(values) / values.length;
}

function total(values: number[]) {
  return values.reduce((sum, value) => sum + value, 0);
}
