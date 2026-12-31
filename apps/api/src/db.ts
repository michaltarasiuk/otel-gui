import Database from "better-sqlite3";
import { attributeText } from "./attributes.ts";
import { IS_ENTRY } from "./calls.ts";
import type { KeyValueJson } from "./gen/opentelemetry/proto/common/v1/common_pb.js";
import type { Span_EventJson, Span_LinkJson } from "./gen/opentelemetry/proto/trace/v1/trace_pb.js";
import { histogramRange, millisToNanos, NANOS_PER_MILLI } from "./histogram.ts";
import type { SpanRow } from "./otlp.ts";
import { IS_PINNED } from "./pins.ts";
import { IS_DATABASE_CALL } from "./service-map.ts";
import { IS_CLIENT_CALL } from "./separated-traces.ts";
import { searchSql } from "./search-sql.ts";

const MAX_COMPARED_SPANS = 1000;
const MAX_COMPARED_TRACES = 500;
const MAX_COMPARED_TRACE_SPANS = 5000;
const MAX_COMMON_ATTRIBUTES = 15;
const MIN_SHARE_DIFFERENCE = 0.2;
const TRACE_ORDER = {
  start: "start_time DESC",
  duration: "end_time - start_time DESC, start_time DESC",
  spans: "span_count DESC, start_time DESC",
  errors: "error_count DESC, start_time DESC",
};

const ATTRIBUTE_TEXT = `
  CASE content.type
    WHEN 'text' THEN content.value
    ELSE attribute.value -> content.fullkey
  END`;

export interface TraceFilters {
  query: string;
  errors: boolean;
  pinned: boolean;
  longerThan?: number;
  from?: number;
  to?: number;
}

interface ListedTraces extends TraceFilters {
  sort: keyof typeof TRACE_ORDER;
  limit: number;
}

interface ComparedTraces extends TraceFilters {
  startedFrom: number;
  startedTo: number;
  shortest: number;
  longest: number;
}

interface CommonAttribute {
  key: string | null;
  value: string | null;
  selected: bigint;
  others: bigint;
  totalSelected: bigint | null;
  totalOthers: bigint | null;
  foundSelected: bigint | null;
  foundOthers: bigint | null;
}

interface TraceSummary {
  traceId: string;
  service: string;
  name: string;
  startTimeUnixNano: bigint;
  endTimeUnixNano: bigint;
  spanCount: bigint;
  errorCount: bigint;
}

interface StoredSpan extends Omit<SpanRow, "kind" | "statusCode"> {
  kind: bigint;
  statusCode: bigint;
}

export function openDatabase(path: string) {
  const db = new Database(path);
  db.pragma("journal_mode = WAL");
  db.defaultSafeIntegers();
  db.function("unicode_lower", { deterministic: true }, (text) => String(text).toLowerCase());
  db.function("attribute_text", { deterministic: true }, (json, key) => {
    const text = attributeText(JSON.parse(String(json)) as KeyValueJson[], String(key));
    return text === "" ? null : text;
  });
  db.exec(`
    CREATE TABLE IF NOT EXISTS spans (
      project_id TEXT NOT NULL,
      trace_id TEXT NOT NULL,
      span_id TEXT NOT NULL,
      parent_span_id TEXT,
      service TEXT NOT NULL,
      name TEXT NOT NULL,
      kind INTEGER NOT NULL,
      start_time_unix_nano INTEGER NOT NULL,
      end_time_unix_nano INTEGER NOT NULL,
      status_code INTEGER NOT NULL,
      status_message TEXT NOT NULL,
      scope_name TEXT NOT NULL,
      scope_version TEXT NOT NULL,
      attributes TEXT NOT NULL,
      events TEXT NOT NULL,
      links TEXT NOT NULL,
      resource_attributes TEXT NOT NULL,
      PRIMARY KEY (project_id, trace_id, span_id)
    ) STRICT;
    CREATE INDEX IF NOT EXISTS spans_summary ON spans (
      project_id, trace_id, start_time_unix_nano, end_time_unix_nano, status_code, service, name
    );
    CREATE INDEX IF NOT EXISTS spans_failed ON spans (project_id, start_time_unix_nano)
    WHERE status_code = 2;
    CREATE INDEX IF NOT EXISTS spans_failed_parents ON spans (project_id, trace_id, parent_span_id)
    WHERE status_code = 2;
    CREATE INDEX IF NOT EXISTS spans_entries ON spans (
      project_id, start_time_unix_nano, end_time_unix_nano, service, name, status_code,
      parent_span_id, kind
    ) WHERE ${IS_ENTRY};
    CREATE INDEX IF NOT EXISTS spans_databases ON spans (project_id, start_time_unix_nano)
    WHERE ${IS_DATABASE_CALL};
    CREATE TABLE IF NOT EXISTS services (
      project_id TEXT NOT NULL,
      service TEXT NOT NULL,
      PRIMARY KEY (project_id, service)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS pinned_traces (
      project_id TEXT NOT NULL,
      trace_id TEXT NOT NULL,
      note TEXT NOT NULL,
      PRIMARY KEY (project_id, trace_id)
    ) STRICT;
    CREATE INDEX IF NOT EXISTS spans_calls ON spans (project_id, start_time_unix_nano)
    WHERE ${IS_CLIENT_CALL};
    CREATE TABLE IF NOT EXISTS known_errors (
      project_id TEXT NOT NULL,
      error_id TEXT NOT NULL,
      first_seen INTEGER NOT NULL,
      PRIMARY KEY (project_id, error_id)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS logs (
      id INTEGER PRIMARY KEY,
      project_id TEXT NOT NULL,
      time_unix_nano INTEGER NOT NULL,
      severity INTEGER NOT NULL,
      severity_text TEXT NOT NULL,
      event_name TEXT NOT NULL,
      body TEXT NOT NULL,
      service TEXT NOT NULL,
      trace_id TEXT,
      span_id TEXT,
      scope_name TEXT NOT NULL,
      scope_version TEXT NOT NULL,
      attributes TEXT NOT NULL,
      resource_attributes TEXT NOT NULL
    ) STRICT;
    CREATE INDEX IF NOT EXISTS logs_time ON logs (project_id, time_unix_nano);
    CREATE INDEX IF NOT EXISTS logs_trace ON logs (project_id, trace_id, time_unix_nano);
    CREATE TABLE IF NOT EXISTS metric_series (
      id INTEGER PRIMARY KEY,
      project_id TEXT NOT NULL,
      name TEXT NOT NULL,
      kind TEXT NOT NULL,
      unit TEXT NOT NULL,
      description TEXT NOT NULL,
      is_delta INTEGER NOT NULL,
      service TEXT NOT NULL,
      scope_name TEXT NOT NULL,
      scope_version TEXT NOT NULL,
      attributes TEXT NOT NULL,
      resource_attributes TEXT NOT NULL,
      UNIQUE (
        project_id, name, kind, is_delta, service, scope_name, scope_version, attributes,
        resource_attributes
      )
    ) STRICT;
    CREATE TABLE IF NOT EXISTS metric_points (
      series_id INTEGER NOT NULL REFERENCES metric_series (id) ON DELETE CASCADE,
      time_unix_nano INTEGER NOT NULL,
      start_time_unix_nano INTEGER NOT NULL,
      value REAL,
      count INTEGER,
      min REAL,
      max REAL,
      bounds TEXT NOT NULL,
      buckets TEXT NOT NULL,
      exemplars TEXT NOT NULL,
      PRIMARY KEY (series_id, time_unix_nano)
    ) STRICT, WITHOUT ROWID;
    CREATE INDEX IF NOT EXISTS metric_points_time ON metric_points (time_unix_nano);
    INSERT OR IGNORE INTO services (project_id, service)
    SELECT project_id, service FROM spans GROUP BY project_id, service ORDER BY min(rowid)
  `);
  return db;
}

export function upsertSpans(db: Database.Database, projectId: string, spans: SpanRow[]) {
  const upsert = db.prepare<SpanRow & { projectId: string }>(`
    INSERT INTO spans (
      project_id, trace_id, span_id, parent_span_id, service, name, kind,
      start_time_unix_nano, end_time_unix_nano, status_code, status_message,
      scope_name, scope_version, attributes, events, links, resource_attributes
    ) VALUES (
      @projectId, @traceId, @spanId, @parentSpanId, @service, @name, @kind,
      @startTimeUnixNano, @endTimeUnixNano, @statusCode, @statusMessage,
      @scopeName, @scopeVersion, @attributes, @events, @links, @resourceAttributes
    )
    ON CONFLICT (project_id, trace_id, span_id) DO UPDATE SET
      parent_span_id = excluded.parent_span_id,
      service = excluded.service,
      name = excluded.name,
      kind = excluded.kind,
      start_time_unix_nano = excluded.start_time_unix_nano,
      end_time_unix_nano = excluded.end_time_unix_nano,
      status_code = excluded.status_code,
      status_message = excluded.status_message,
      scope_name = excluded.scope_name,
      scope_version = excluded.scope_version,
      attributes = excluded.attributes,
      events = excluded.events,
      links = excluded.links,
      resource_attributes = excluded.resource_attributes
  `);
  db.transaction(() => {
    for (const span of spans) upsert.run({ ...span, projectId });
    addServices(db, projectId, spans);
  })();
}

export function addServices(db: Database.Database, projectId: string, rows: { service: string }[]) {
  const add = db.prepare("INSERT OR IGNORE INTO services (project_id, service) VALUES (?, ?)");
  for (const service of new Set(rows.map((row) => row.service))) add.run(projectId, service);
}

export function listTraces(db: Database.Database, projectId: string, filters: ListedTraces) {
  const { sql, parameters } = matchingTraces(projectId, filters);
  const order = TRACE_ORDER[filters.sort];
  const traces = db.prepare<Record<string, unknown>, TraceSummary>(`
    WITH recent AS (
      ${sql}
      ORDER BY ${order}
      LIMIT @limit
    )
    SELECT
      recent.trace_id AS traceId,
      root.service,
      root.name,
      start_time AS startTimeUnixNano,
      end_time AS endTimeUnixNano,
      span_count AS spanCount,
      error_count AS errorCount
    FROM recent
    CROSS JOIN spans AS root ON root.project_id = @projectId
      AND root.trace_id = recent.trace_id
      AND root.span_id = (
        SELECT span_id
        FROM spans
        WHERE project_id = @projectId AND trace_id = recent.trace_id
        ORDER BY parent_span_id IS NOT NULL, start_time_unix_nano
        LIMIT 1
      )
    ORDER BY ${order}
  `);

  return traces.all({ ...parameters, limit: filters.limit }).map((trace) => ({
    traceId: trace.traceId,
    service: trace.service,
    name: trace.name,
    startTimeUnixNano: String(trace.startTimeUnixNano),
    durationNano: String(trace.endTimeUnixNano - trace.startTimeUnixNano),
    spanCount: Number(trace.spanCount),
    errorCount: Number(trace.errorCount),
  }));
}

export function traceHistogram(db: Database.Database, projectId: string, filters: TraceFilters) {
  const { first, last } = db
    .prepare<[string], { first: bigint | null; last: bigint | null }>(
      `SELECT min(start_time_unix_nano) AS first, max(start_time_unix_nano) AS last
      FROM spans
      WHERE project_id = ?`,
    )
    .get(projectId)!;
  if (first === null || last === null) return null;

  const { sql, parameters } = matchingTraces(projectId, filters);
  const { from, to, step } = histogramRange(first, last, filters);
  const buckets = db
    .prepare<Record<string, unknown>, { bucket: bigint; traces: bigint; failed: bigint }>(
      `SELECT
        start_time / @stepNanos AS bucket,
        count(*) AS traces,
        sum(error_count > 0) AS failed
      FROM (${sql})
      GROUP BY bucket
      ORDER BY bucket`,
    )
    .all({ ...parameters, stepNanos: BigInt(step) * NANOS_PER_MILLI });

  return {
    from,
    to,
    step,
    buckets: buckets.map(({ bucket, traces, failed }) => ({
      start: Number(bucket) * step,
      traces: Number(traces),
      failed: Number(failed),
    })),
  };
}

export function commonAttributes(
  db: Database.Database,
  projectId: string,
  { startedFrom, startedTo, shortest, longest, ...filters }: ComparedTraces,
) {
  const { sql, parameters } = matchingTraces(projectId, filters);
  const rows = db
    .prepare<Record<string, unknown>, CommonAttribute>(
      `WITH matching AS MATERIALIZED (${sql}),
      flagged AS (
        SELECT
          trace_id,
          start_time,
          span_count,
          start_time BETWEEN @startedFrom AND @startedTo
            AND end_time - start_time BETWEEN @shortest AND @longest
            AS is_selected
        FROM matching
      ),
      ranked AS (
        SELECT
          trace_id,
          is_selected,
          row_number() OVER newest AS position,
          sum(span_count) OVER newest - span_count AS newer_spans
        FROM flagged
        WINDOW newest AS (
          PARTITION BY is_selected ORDER BY start_time DESC ROWS UNBOUNDED PRECEDING
        )
      ),
      compared AS MATERIALIZED (
        SELECT trace_id, is_selected
        FROM ranked
        WHERE position <= @maxTraces AND newer_spans < @maxSpans
      ),
      traits AS (
        SELECT trace_id, is_selected, 'span' AS key, name AS value
        FROM compared JOIN spans USING (trace_id)
        WHERE project_id = @projectId
        ${["attributes", "resource_attributes"]
          .map(
            (column) => `
            UNION ALL
            SELECT trace_id, is_selected, attribute.value ->> 'key', ${ATTRIBUTE_TEXT}
            FROM compared JOIN spans USING (trace_id),
              json_each(${column}) AS attribute,
              json_each(attribute.value, '$.value') AS content
            WHERE project_id = @projectId AND content.key NOT IN ('arrayValue', 'kvlistValue')`,
          )
          .join("\n")}
      ),
      totals AS (
        SELECT sum(is_selected) AS selected, sum(NOT is_selected) AS others FROM compared
      ),
      found AS (
        SELECT sum(is_selected) AS selected, sum(NOT is_selected) AS others FROM flagged
      )
      SELECT
        key,
        value,
        count(DISTINCT CASE WHEN is_selected THEN trace_id END) AS selected,
        count(DISTINCT CASE WHEN NOT is_selected THEN trace_id END) AS others,
        totals.selected AS totalSelected,
        totals.others AS totalOthers,
        found.selected AS foundSelected,
        found.others AS foundOthers
      FROM totals JOIN found LEFT JOIN traits
      GROUP BY key, value`,
    )
    .all({
      ...parameters,
      startedFrom: millisToNanos(startedFrom),
      startedTo: millisToNanos(startedTo),
      shortest: millisToNanos(shortest),
      longest: millisToNanos(longest),
      maxTraces: MAX_COMPARED_TRACES,
      maxSpans: MAX_COMPARED_TRACE_SPANS,
    });

  const totalSelected = Number(rows[0]?.totalSelected ?? 0);
  const totalOthers = Number(rows[0]?.totalOthers ?? 0);
  return {
    selected: Number(rows[0]?.foundSelected ?? 0),
    others: Number(rows[0]?.foundOthers ?? 0),
    attributes: rows
      .map(({ key, value, selected, others }) => ({
        key: key ?? "",
        value: value ?? "",
        selected: Number(selected) / Math.max(totalSelected, 1),
        others: Number(others) / Math.max(totalOthers, 1),
      }))
      .filter(({ selected, others }) => selected - others >= MIN_SHARE_DIFFERENCE)
      .toSorted((a, b) => b.selected - b.others - (a.selected - a.others))
      .slice(0, MAX_COMMON_ATTRIBUTES),
  };
}

function matchingTraces(projectId: string, filters: TraceFilters) {
  const { query, errors, pinned, longerThan, from, to } = filters;
  const search = searchSql(query, ["name", "service", "trace_id"]);
  const conditions = search.words.map((matches) => `max(${matches})`);
  if (errors) conditions.push("error_count > 0");
  if (longerThan !== undefined) conditions.push("end_time - start_time > @longerThan");
  if (from !== undefined) conditions.push("start_time >= @from");
  if (to !== undefined) conditions.push("start_time < @to");

  return {
    sql: `
      SELECT
        trace_id,
        min(start_time_unix_nano) AS start_time,
        max(end_time_unix_nano) AS end_time,
        count(*) AS span_count,
        sum(status_code = 2) AS error_count
      FROM spans
      WHERE project_id = @projectId
        ${pinned ? `AND ${IS_PINNED}` : ""}
        ${search.attributes
          .map(
            (matches) =>
              `AND trace_id IN (SELECT trace_id FROM spans WHERE project_id = @projectId AND ${matches})`,
          )
          .join("\n")}
      GROUP BY trace_id
      ${conditions.length > 0 ? `HAVING ${conditions.join(" AND ")}` : ""}
    `,
    parameters: {
      projectId,
      longerThan: longerThan === undefined ? undefined : millisToNanos(longerThan),
      from: from === undefined ? undefined : millisToNanos(from),
      to: to === undefined ? undefined : millisToNanos(to),
      ...search.parameters,
    },
  };
}

export function deleteAll(db: Database.Database, projectId: string) {
  db.transaction(() => {
    db.prepare(`DELETE FROM spans WHERE project_id = @projectId AND NOT ${IS_PINNED}`).run({
      projectId,
    });
    db.prepare(
      `DELETE FROM logs WHERE project_id = @projectId AND (trace_id IS NULL OR NOT ${IS_PINNED})`,
    ).run({ projectId });
    db.prepare("DELETE FROM known_errors WHERE project_id = ?").run(projectId);
    db.prepare("DELETE FROM metric_series WHERE project_id = ?").run(projectId);
    db.prepare(`
      DELETE FROM services
      WHERE project_id = @projectId
        AND service NOT IN (SELECT service FROM spans WHERE project_id = @projectId)
    `).run({ projectId });
  })();
  db.exec("VACUUM");
}

export function deleteOldTraces(db: Database.Database, projectId: string, maxSpans: number) {
  const { total } = db
    .prepare<{ projectId: string }, { total: bigint }>(
      `SELECT count(*) AS total FROM spans WHERE project_id = @projectId AND NOT ${IS_PINNED}`,
    )
    .get({ projectId })!;
  if (total <= maxSpans) return;

  db.prepare(`
    WITH traces AS (
      SELECT trace_id, count(*) AS span_count, max(rowid) AS last_arrival
      FROM spans
      WHERE project_id = @projectId AND NOT ${IS_PINNED}
      GROUP BY trace_id
    ), counted AS (
      SELECT trace_id, sum(span_count) OVER (ORDER BY last_arrival DESC) - span_count AS newer_spans
      FROM traces
    )
    DELETE FROM spans
    WHERE project_id = @projectId
      AND trace_id IN (SELECT trace_id FROM counted WHERE newer_spans >= @maxSpans)
  `).run({ projectId, maxSpans });
}

export function listServices(db: Database.Database, projectId: string) {
  return db
    .prepare<[string], string>("SELECT service FROM services WHERE project_id = ? ORDER BY rowid")
    .pluck()
    .all(projectId);
}

export function usualDuration(
  db: Database.Database,
  projectId: string,
  { service, name, traceId }: { service: string; name: string; traceId: string },
) {
  const durations = db
    .prepare<Record<string, unknown>, bigint>(
      `SELECT end_time_unix_nano - start_time_unix_nano
      FROM spans
      WHERE project_id = @projectId
        AND service = @service
        AND name = @name
        AND trace_id <> @traceId
      ORDER BY start_time_unix_nano DESC
      LIMIT ${MAX_COMPARED_SPANS}`,
    )
    .pluck()
    .all({ projectId, service, name, traceId })
    .toSorted((a, b) => Number(a - b));
  return {
    calls: durations.length,
    medianNano: String(durations[Math.floor(durations.length / 2)] ?? 0),
  };
}

export function countSpans(db: Database.Database, projectId: string, traceId: string) {
  const spanCount = db
    .prepare<[string, string], bigint>(
      "SELECT count(*) FROM spans WHERE project_id = ? AND trace_id = ?",
    )
    .pluck()
    .get(projectId, traceId)!;
  return Number(spanCount);
}

export function getSpans(db: Database.Database, projectId: string, traceId: string) {
  const spans = db.prepare<{ projectId: string; traceId: string }, StoredSpan>(`
    SELECT
      trace_id AS traceId,
      span_id AS spanId,
      parent_span_id AS parentSpanId,
      service,
      name,
      kind,
      start_time_unix_nano AS startTimeUnixNano,
      end_time_unix_nano AS endTimeUnixNano,
      status_code AS statusCode,
      status_message AS statusMessage,
      scope_name AS scopeName,
      scope_version AS scopeVersion,
      attributes,
      events,
      links,
      resource_attributes AS resourceAttributes
    FROM spans
    WHERE project_id = @projectId AND trace_id = @traceId
    ORDER BY start_time_unix_nano
  `);

  return spans.all({ projectId, traceId }).map((span) => ({
    ...span,
    kind: Number(span.kind),
    startTimeUnixNano: String(span.startTimeUnixNano),
    endTimeUnixNano: String(span.endTimeUnixNano),
    statusCode: Number(span.statusCode),
    attributes: JSON.parse(span.attributes) as KeyValueJson[],
    events: JSON.parse(span.events) as Span_EventJson[],
    links: JSON.parse(span.links) as Span_LinkJson[],
    resourceAttributes: JSON.parse(span.resourceAttributes) as KeyValueJson[],
  }));
}
