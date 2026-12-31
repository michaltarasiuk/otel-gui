import type { Database } from "better-sqlite3";
import { summarizeCalls } from "./calls.ts";
import { millisToNanos, NANOS_PER_MILLI } from "./histogram.ts";
import type { TimeLimits } from "./histogram.ts";

interface StoredEdge {
  source: string;
  target: string;
  calls: bigint;
  failed: bigint;
  p95: number;
}

export const IS_DATABASE_CALL = `instr(attributes, '"key":"db.system') > 0`;
export const DATABASE_SYSTEM = `coalesce(
  attribute_text(attributes, 'db.system.name'), attribute_text(attributes, 'db.system')
)`;

export function serviceMap(db: Database, projectId: string, { from, to }: TimeLimits) {
  const parameters = {
    projectId,
    from: millisToNanos(from ?? 0),
    to: millisToNanos(to ?? Number.MAX_SAFE_INTEGER),
  };
  const calls = db
    .prepare<Record<string, unknown>, StoredEdge>(
      `SELECT
        parent.service AS source,
        child.service AS target,
        count(*) AS calls,
        sum(child.status_code = 2) AS failed,
        percentile(child.end_time_unix_nano - child.start_time_unix_nano, 95) AS p95
      FROM spans AS child
      JOIN spans AS parent ON parent.project_id = child.project_id
        AND parent.trace_id = child.trace_id
        AND parent.span_id = child.parent_span_id
      WHERE child.project_id = @projectId
        AND child.kind IN (2, 5)
        AND child.start_time_unix_nano >= @from
        AND child.start_time_unix_nano < @to
        AND child.service <> parent.service
      GROUP BY parent.service, child.service`,
    )
    .all(parameters);
  const databaseCalls = db
    .prepare<Record<string, unknown>, StoredEdge>(
      `SELECT
        service AS source,
        ${DATABASE_SYSTEM} AS target,
        count(*) AS calls,
        sum(status_code = 2) AS failed,
        percentile(end_time_unix_nano - start_time_unix_nano, 95) AS p95
      FROM spans
      WHERE project_id = @projectId
        AND ${IS_DATABASE_CALL}
        AND start_time_unix_nano >= @from
        AND start_time_unix_nano < @to
      GROUP BY source, target
      HAVING target IS NOT NULL`,
    )
    .all(parameters);

  return {
    services: (summarizeCalls(db, projectId, { from, to })?.rows ?? []).map(
      ({ name, calls: received, failed, p95 }) => ({ name, calls: received, failed, p95 }),
    ),
    calls: calls.map(toEdge),
    databaseCalls: databaseCalls.map(toEdge),
  };
}

function toEdge({ source, target, calls, failed, p95 }: StoredEdge) {
  return {
    source,
    target,
    calls: Number(calls),
    failed: Number(failed),
    p95: p95 / Number(NANOS_PER_MILLI),
  };
}
