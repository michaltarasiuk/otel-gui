import type { Database } from "better-sqlite3";
import { emptySteps, millisToNanos, NANOS_PER_MILLI, smallChartRange } from "./histogram.ts";
import type { TimeLimits } from "./histogram.ts";

interface CallFilters extends TimeLimits {
  service?: string;
}

interface CallTotals {
  name: string;
  calls: bigint;
  failed: bigint;
  median: number;
  p95: number;
}

export const IS_ENTRY = "(parent_span_id IS NULL OR kind IN (2, 5))";
const NANOS = Number(NANOS_PER_MILLI);

export function summarizeCalls(
  db: Database,
  projectId: string,
  { service, from, to }: CallFilters,
) {
  const parameters = {
    projectId,
    service,
    from: millisToNanos(from ?? 0),
    to: millisToNanos(to ?? Number.MAX_SAFE_INTEGER),
  };
  const key = service === undefined ? "service" : "name";
  const where = `project_id = @projectId
    AND ${IS_ENTRY}
    AND start_time_unix_nano >= @from
    AND start_time_unix_nano < @to
    ${service === undefined ? "" : "AND service = @service"}`;
  const { first, last } = db
    .prepare<Record<string, unknown>, { first: bigint | null; last: bigint | null }>(
      `SELECT min(start_time_unix_nano) AS first, max(start_time_unix_nano) AS last
      FROM spans
      WHERE ${where}`,
    )
    .get(parameters)!;
  if (first === null || last === null) return null;

  const range = smallChartRange(first, last, { from, to });
  const totals = `
    count(*) AS calls,
    sum(status_code = 2) AS failed,
    percentile(end_time_unix_nano - start_time_unix_nano, 50) AS median,
    percentile(end_time_unix_nano - start_time_unix_nano, 95) AS p95`;
  const rows = db
    .prepare<Record<string, unknown>, CallTotals>(
      `SELECT ${key} AS name, ${totals}
      FROM spans
      WHERE ${where}
      GROUP BY ${key}`,
    )
    .all(parameters);
  const steps = db
    .prepare<Record<string, unknown>, CallTotals & { bucket: bigint }>(
      `SELECT ${key} AS name, start_time_unix_nano / @stepNanos AS bucket, ${totals}
      FROM spans
      WHERE ${where}
      GROUP BY ${key}, bucket`,
    )
    .all({ ...parameters, stepNanos: BigInt(range.step) * NANOS_PER_MILLI });
  const stepsOf = Map.groupBy(steps, ({ name }) => name);

  return {
    ...range,
    rows: rows.map(({ name, calls, failed, median, p95 }) => {
      const callCounts = emptySteps(range, 0);
      const failedCounts = emptySteps(range, 0);
      const p95s = emptySteps<number | null>(range, null);
      for (const step of stepsOf.get(name) ?? []) {
        const index = Number(step.bucket) - range.from / range.step;
        callCounts[index] = Number(step.calls);
        failedCounts[index] = Number(step.failed);
        p95s[index] = step.p95 / NANOS;
      }
      return {
        name,
        calls: Number(calls),
        failed: Number(failed),
        median: median / NANOS,
        p95: p95 / NANOS,
        callCounts,
        failedCounts,
        p95s,
      };
    }),
  };
}
