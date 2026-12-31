import type { Database } from "better-sqlite3";
import { addServices } from "./db.ts";
import type { KeyValueJson } from "./gen/opentelemetry/proto/common/v1/common_pb.js";
import { histogramRange, millisToNanos, NANOS_PER_MILLI } from "./histogram.ts";
import type { LogRow } from "./otlp-logs.ts";
import { IS_PINNED } from "./pins.ts";
import { searchSql } from "./search-sql.ts";

export interface LogFilters {
  query: string;
  minSeverity: number;
  service?: string;
  traceId?: string;
  from?: number;
  to?: number;
}

interface StoredLog extends Omit<LogRow, "severity"> {
  id: bigint;
  severity: bigint;
}

const WARNING = 13;
const ERROR = 17;

export function insertLogs(db: Database, projectId: string, logs: LogRow[]) {
  const insert = db.prepare<LogRow & { projectId: string }>(`
    INSERT INTO logs (
      project_id, time_unix_nano, severity, severity_text, event_name, body, service,
      trace_id, span_id, scope_name, scope_version, attributes, resource_attributes
    ) VALUES (
      @projectId, @timeUnixNano, @severity, @severityText, @eventName, @body, @service,
      @traceId, @spanId, @scopeName, @scopeVersion, @attributes, @resourceAttributes
    )
  `);
  db.transaction(() => {
    for (const log of logs) insert.run({ ...log, projectId });
    addServices(db, projectId, logs);
  })();
}

export function listLogs(
  db: Database,
  projectId: string,
  { limit, ...filters }: LogFilters & { limit: number },
) {
  const { where, parameters } = matchingLogs(projectId, filters);
  const logs = db.prepare<Record<string, unknown>, StoredLog>(`
    SELECT
      id,
      time_unix_nano AS timeUnixNano,
      severity,
      severity_text AS severityText,
      event_name AS eventName,
      body,
      service,
      trace_id AS traceId,
      span_id AS spanId,
      scope_name AS scopeName,
      scope_version AS scopeVersion,
      attributes,
      resource_attributes AS resourceAttributes
    FROM logs
    WHERE ${where}
    ORDER BY time_unix_nano DESC, id DESC
    LIMIT @limit
  `);

  return logs.all({ ...parameters, limit }).map((log) => ({
    ...log,
    id: Number(log.id),
    timeUnixNano: String(log.timeUnixNano),
    severity: Number(log.severity),
    attributes: JSON.parse(log.attributes) as KeyValueJson[],
    resourceAttributes: JSON.parse(log.resourceAttributes) as KeyValueJson[],
  }));
}

export function logHistogram(db: Database, projectId: string, filters: LogFilters) {
  const { first, last } = db
    .prepare<[string], { first: bigint | null; last: bigint | null }>(
      `SELECT min(time_unix_nano) AS first, max(time_unix_nano) AS last
      FROM logs
      WHERE project_id = ?`,
    )
    .get(projectId)!;
  if (first === null || last === null) return null;

  const { where, parameters } = matchingLogs(projectId, filters);
  const { from, to, step } = histogramRange(first, last, filters);
  const buckets = db
    .prepare<
      Record<string, unknown>,
      { bucket: bigint; errors: bigint; warnings: bigint; others: bigint }
    >(
      `SELECT
        time_unix_nano / @stepNanos AS bucket,
        sum(severity >= ${ERROR}) AS errors,
        sum(severity >= ${WARNING} AND severity < ${ERROR}) AS warnings,
        sum(severity < ${WARNING}) AS others
      FROM logs
      WHERE ${where}
      GROUP BY bucket
      ORDER BY bucket`,
    )
    .all({ ...parameters, stepNanos: BigInt(step) * NANOS_PER_MILLI });

  return {
    from,
    to,
    step,
    buckets: buckets.map(({ bucket, errors, warnings, others }) => ({
      start: Number(bucket) * step,
      errors: Number(errors),
      warnings: Number(warnings),
      others: Number(others),
    })),
  };
}

export function deleteOldLogs(db: Database, projectId: string, maxLogs: number) {
  db.prepare(`
    DELETE FROM logs
    WHERE project_id = @projectId
      AND id <= (
        SELECT id FROM logs WHERE project_id = @projectId ORDER BY id DESC LIMIT 1 OFFSET @maxLogs
      )
      AND (trace_id IS NULL OR NOT ${IS_PINNED})
  `).run({ projectId, maxLogs });
}

export function matchingLogs(projectId: string, filters: LogFilters) {
  const { query, minSeverity, service, traceId, from, to } = filters;
  const search = searchSql(query, ["body", "event_name", "service", "coalesce(trace_id, '')"]);
  const conditions = ["project_id = @projectId", ...search.words, ...search.attributes];
  if (minSeverity > 0) conditions.push("severity >= @minSeverity");
  if (service !== undefined) conditions.push("service = @service");
  if (traceId !== undefined) conditions.push("trace_id = @traceId");
  if (from !== undefined) conditions.push("time_unix_nano >= @from");
  if (to !== undefined) conditions.push("time_unix_nano < @to");

  return {
    where: conditions.join(" AND "),
    parameters: {
      ...search.parameters,
      projectId,
      minSeverity,
      service,
      traceId,
      from: from === undefined ? undefined : millisToNanos(from),
      to: to === undefined ? undefined : millisToNanos(to),
    },
  };
}
