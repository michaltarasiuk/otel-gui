import type { Database } from "better-sqlite3";
import { attributeText } from "./attributes.ts";
import type { KeyValueJson } from "./gen/opentelemetry/proto/common/v1/common_pb.js";
import { groupId } from "./group-id.ts";
import { countPerStep, millisToNanos, NANOS_PER_MILLI, smallChartRange } from "./histogram.ts";
import type { TimeLimits } from "./histogram.ts";
import { queryPattern } from "./query-pattern.ts";
import { IS_DATABASE_CALL } from "./service-map.ts";

interface DatabaseSpan {
  traceId: string;
  spanId: string;
  service: string;
  name: string;
  time: bigint;
  durationNano: bigint;
  statusCode: bigint;
  attributes: string;
}

const MAX_SPANS = 10_000;
const MAX_SLOWEST = 20;
const ERROR = 2n;

export function listQueries(db: Database, projectId: string, { from, to }: TimeLimits) {
  const spans = db
    .prepare<Record<string, unknown>, DatabaseSpan>(
      `SELECT
        trace_id AS traceId,
        span_id AS spanId,
        service,
        name,
        start_time_unix_nano AS time,
        end_time_unix_nano - start_time_unix_nano AS durationNano,
        status_code AS statusCode,
        attributes
      FROM spans
      WHERE project_id = @projectId
        AND ${IS_DATABASE_CALL}
        AND start_time_unix_nano >= @from
        AND start_time_unix_nano < @to
      ORDER BY start_time_unix_nano DESC
      LIMIT ${MAX_SPANS}`,
    )
    .all({
      projectId,
      from: millisToNanos(from ?? 0),
      to: millisToNanos(to ?? Number.MAX_SAFE_INTEGER),
    });
  const newest = spans[0];
  const oldest = spans.at(-1);
  if (!newest || !oldest) return null;

  const range = smallChartRange(oldest.time, newest.time, { from, to });
  const groups = Map.groupBy(spans.map(describeCall), ({ id }) => id);
  return {
    isCut: spans.length === MAX_SPANS,
    queries: [...groups.values()].map((calls) => {
      const { id, text, system, service } = calls[0]!;
      const slowest = calls.toSorted((a, b) => b.duration - a.duration);
      const failed = calls.filter(({ statusCode }) => statusCode === ERROR);
      const perTrace = [...Map.groupBy(calls, ({ traceId }) => traceId)].map(
        ([traceId, repeats]) => ({ traceId, count: repeats.length }),
      );
      return {
        id,
        text,
        system,
        service,
        count: calls.length,
        failed: failed.length,
        traceCount: perTrace.length,
        total: calls.reduce((sum, { duration }) => sum + duration, 0),
        median: slowest[Math.floor(slowest.length / 2)]!.duration,
        p95: slowest[Math.floor((slowest.length - 1) * 0.05)]!.duration,
        mostRepeated: perTrace.reduce((most, trace) => (trace.count > most.count ? trace : most)),
        counts: countPerStep(calls.map(toMillis), range),
        failedCounts: countPerStep(failed.map(toMillis), range),
        slowest: slowest.slice(0, MAX_SLOWEST).map(({ traceId, spanId, duration, time }) => ({
          traceId,
          spanId,
          duration,
          timeUnixNano: String(time),
        })),
      };
    }),
  };
}

function describeCall({ attributes: json, name, durationNano, ...span }: DatabaseSpan) {
  const attributes = JSON.parse(json) as KeyValueJson[];
  const query =
    attributeText(attributes, "db.query.text") || attributeText(attributes, "db.statement") || name;
  const system =
    attributeText(attributes, "db.system.name") || attributeText(attributes, "db.system");
  const text = queryPattern(query, system);
  return {
    ...span,
    id: groupId([span.service, system, text]),
    text,
    system,
    duration: Number(durationNano) / Number(NANOS_PER_MILLI),
  };
}

function toMillis({ time }: { time: bigint }) {
  return Number(time / NANOS_PER_MILLI);
}
