import type { Database } from "better-sqlite3";
import { addServices } from "./db.ts";
import type { KeyValueJson } from "./gen/opentelemetry/proto/common/v1/common_pb.js";
import { histogramRange, millisToNanos } from "./histogram.ts";
import { changesOf, mergeBuckets, percentile } from "./metric-math.ts";
import type { Change, Sample } from "./metric-math.ts";
import type { MetricKind, PointRow, SeriesRow, StoredExemplar } from "./otlp-metrics.ts";

export interface MetricFilters {
  name: string;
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

interface StoredSeries extends Omit<SeriesRow, "isMonotonic" | "isDelta"> {
  id: bigint;
  isMonotonic: bigint;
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
const SERVICE_KEY = "service.name";
const POINT_COLUMNS = `
  series_id AS seriesId,
  time_unix_nano / 1000000.0 AS time,
  start_time_unix_nano / 1000000.0 AS startTime,
  value, count, min, max, bounds, buckets, exemplars`;

export function insertPoints(db: Database, projectId: string, points: PointRow[]) {
  const addSeries = db.prepare(`
    INSERT OR IGNORE INTO metric_series (
      project_id, name, kind, unit, description, is_monotonic, is_delta, service, attributes,
      resource_attributes
    ) VALUES (
      @projectId, @name, @kind, @unit, @description, @isMonotonic, @isDelta, @service, @attributes,
      @resourceAttributes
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
    WHERE project_id = @projectId AND name = @name AND kind = @kind AND service = @service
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
      GROUP BY name
      ORDER BY name`,
    )
    .all(projectId)
    .map((metric) => ({ ...metric, series: Number(metric.series) }));
}

export function readMetric(db: Database, projectId: string, filters: MetricFilters) {
  const stored = db
    .prepare<[string, string], StoredSeries>(
      `SELECT
        id, name, kind, unit, description, is_monotonic AS isMonotonic, is_delta AS isDelta,
        service, attributes, resource_attributes AS resourceAttributes
      FROM metric_series
      WHERE project_id = ? AND name = ?`,
    )
    .all(projectId, filters.name);
  const [first] = stored;
  if (!first) return null;

  const ids = JSON.stringify(stored.map(({ id }) => Number(id)));
  const limits = db
    .prepare<[string], { first: bigint | null; last: bigint | null }>(
      `SELECT min(time_unix_nano) AS first, max(time_unix_nano) AS last
      FROM metric_points
      WHERE series_id IN (SELECT value FROM json_each(?))`,
    )
    .get(ids)!;
  if (limits.first === null || limits.last === null) return null;

  const rough = histogramRange(limits.first, limits.last, filters);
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
    .all({ ids, from: millisToNanos(rough.from), to: millisToNanos(rough.to) });

  const pointsOf = Map.groupBy(points, ({ seriesId }) => seriesId);
  const range = histogramRange(
    limits.first,
    limits.last,
    filters,
    usualGap([...pointsOf.values()]),
  );
  const isInRange = ({ time }: { time: number }) => time >= range.from && time < range.to;

  const series = stored.map((description): Series => {
    const samples = (pointsOf.get(description.id) ?? []).map(toSample);
    return {
      group: groupOf(description, filters.groupBy),
      samples: samples.filter(isInRange),
      changes: changesOf(samples, description.isDelta === 1n).filter(isInRange),
    };
  });
  const pointsFrom =
    first.kind === "histogram"
      ? summarizeHistogram
      : first.kind === "sum" && first.isMonotonic === 1n
        ? summarizeRate
        : first.kind === "sum"
          ? summarizeTotal
          : summarizeGauge;
  const groups = [...Map.groupBy(series, ({ group }) => group)]
    .map(([name, members]) => ({ name, points: pointsFrom(members, range.step) }))
    .filter((group) => group.points.length > 0)
    .toSorted((a, b) => size(b.points) - size(a.points));

  return {
    ...range,
    name: first.name,
    kind: first.kind,
    unit: first.unit,
    description: first.description,
    isRate: first.kind === "sum" && first.isMonotonic === 1n,
    keys: groupKeys(stored),
    groupCount: groups.length,
    groups: groups.slice(0, MAX_GROUPS),
    exemplars: points
      .flatMap(({ exemplars }) => JSON.parse(exemplars) as StoredExemplar[])
      .filter(isInRange)
      .slice(-MAX_EXEMPLARS),
  };
}

export function deleteOldPoints(db: Database, projectId: string, maxPoints: number) {
  db.transaction(() => {
    db.prepare(`
      DELETE FROM metric_points
      WHERE time_unix_nano <= (
        SELECT time_unix_nano FROM metric_points ORDER BY time_unix_nano DESC LIMIT 1 OFFSET ?
      )
    `).run(maxPoints);
    db.prepare(`
      DELETE FROM metric_series
      WHERE project_id = ? AND id NOT IN (SELECT series_id FROM metric_points)
    `).run(projectId);
  })();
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

function summarizeRate(members: Series[], step: number) {
  return summarize(
    members,
    step,
    ({ changes }) => changes,
    (changes) => total(changes.map(perSecond(step, (change) => change.value))),
  );
}

function summarizeHistogram(members: Series[], step: number): MetricPoint[] {
  return bucketize(members, step, ({ changes }) => changes).flatMap(({ time, bySeries }) => {
    const changes = bySeries.flat();
    const count = total(changes.map((change) => change.count));
    if (count === 0) return [];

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
        value: total(bySeries.map(perSecond(step, (change) => change.count))),
        average: total(changes.map((change) => change.value)) / count,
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
  valueOf: (bySeries: Item[][]) => number,
): MetricPoint[] {
  return bucketize(members, step, itemsOf).map(({ time, bySeries }) => ({
    time,
    value: valueOf(bySeries),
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
    for (const [time, items] of own) buckets.set(time, [...(buckets.get(time) ?? []), items]);
  }
  return [...buckets]
    .map(([time, bySeries]) => ({ time, bySeries }))
    .toSorted((a, b) => a.time - b.time);
}

function perSecond(step: number, valueOf: (change: Change) => number) {
  return (changes: Change[]) => {
    const seconds = total(changes.map((change) => change.seconds));
    return total(changes.map(valueOf)) / Math.max(seconds, step / 1000);
  };
}

function toSample(point: StoredPoint): Sample {
  return {
    time: point.time,
    startTime: point.startTime,
    value: point.value ?? 0,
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
  const { value } =
    (JSON.parse(attributes) as KeyValueJson[]).find((item) => item.key === key) ?? {};
  return String(Object.values(value ?? {})[0] ?? "");
}

function groupKeys(stored: StoredSeries[]) {
  const keys = stored.flatMap(({ attributes }) =>
    (JSON.parse(attributes) as KeyValueJson[]).map(({ key = "" }) => key),
  );
  return [SERVICE_KEY, ...[...new Set(keys)].toSorted()];
}

function usualGap(bySeries: { time: number }[][]) {
  const gaps = bySeries
    .flatMap((points) => points.slice(1).map(({ time }, i) => time - points[i]!.time))
    .toSorted((a, b) => a - b);
  return Math.floor(gaps[Math.floor(gaps.length / 2)] ?? 0);
}

function size(points: MetricPoint[]) {
  return average(points.map(({ value }) => Math.abs(value ?? 0)));
}

function extreme(values: (number | null)[], pick: (a: number, b: number) => number) {
  const known = values.filter((value) => value !== null);
  return known.length === 0 ? null : known.reduce((a, b) => pick(a, b));
}

function average(values: number[]) {
  return total(values) / values.length;
}

function total(values: number[]) {
  return values.reduce((sum, value) => sum + value, 0);
}
