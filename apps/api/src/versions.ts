import type { Database } from "better-sqlite3";
import { attributeText } from "./attributes.ts";
import { IS_ENTRY } from "./calls.ts";
import type { KeyValueJson } from "./gen/opentelemetry/proto/common/v1/common_pb.js";
import { millisToNanos, NANOS_PER_MILLI } from "./histogram.ts";
import type { TimeLimits } from "./histogram.ts";

interface VersionCalls {
  version: string;
  name: string;
  calls: bigint;
  failed: bigint;
  median: number;
  p95: number;
  firstCall: bigint;
}

const NANOS = Number(NANOS_PER_MILLI);

export function compareVersions(
  db: Database,
  projectId: string,
  { service, from, to }: TimeLimits & { service: string },
) {
  const parameters = {
    projectId,
    service,
    from: millisToNanos(from ?? 0),
    to: millisToNanos(to ?? Number.MAX_SAFE_INTEGER),
  };
  const where = `project_id = @projectId
    AND ${IS_ENTRY}
    AND service = @service
    AND start_time_unix_nano >= @from
    AND start_time_unix_nano < @to`;
  const resources = db
    .prepare<Record<string, unknown>, string>(
      `SELECT DISTINCT resource_attributes FROM spans WHERE ${where}`,
    )
    .pluck()
    .all(parameters);
  const versionOf = resources.map((resource) => ({
    resource,
    version: attributeText(JSON.parse(resource) as KeyValueJson[], "service.version"),
  }));

  const rows = db
    .prepare<Record<string, unknown>, VersionCalls>(
      `WITH versions AS MATERIALIZED (
        SELECT value ->> 'resource' AS resource, value ->> 'version' AS version
        FROM json_each(@versionOf)
      )
      SELECT
        version,
        name,
        count(*) AS calls,
        sum(status_code = 2) AS failed,
        percentile(end_time_unix_nano - start_time_unix_nano, 50) AS median,
        percentile(end_time_unix_nano - start_time_unix_nano, 95) AS p95,
        min(start_time_unix_nano) AS firstCall
      FROM spans JOIN versions ON resource = resource_attributes
      WHERE ${where} AND version <> ''
      GROUP BY version, name`,
    )
    .all({ ...parameters, versionOf: JSON.stringify(versionOf) });

  return [...Map.groupBy(rows, ({ version }) => version)]
    .map(([version, operations]) => ({
      version,
      firstCall: operations.map(({ firstCall }) => firstCall).reduce((a, b) => (a < b ? a : b)),
      operations: operations.map(({ name, calls, failed, median, p95 }) => ({
        name,
        calls: Number(calls),
        failed: Number(failed),
        median: median / NANOS,
        p95: p95 / NANOS,
      })),
    }))
    .toSorted((a, b) => Number(a.firstCall - b.firstCall))
    .map(({ firstCall, ...version }) => ({ ...version, firstCall: String(firstCall) }));
}
