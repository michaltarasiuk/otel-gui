import type { Database } from "better-sqlite3";
import { attributeText } from "./attributes.ts";
import type { KeyValueJson } from "./gen/opentelemetry/proto/common/v1/common_pb.js";
import type { Span_EventJson } from "./gen/opentelemetry/proto/trace/v1/trace_pb.js";
import { groupId } from "./group-id.ts";
import { countPerStep, millisToNanos, NANOS_PER_MILLI, smallChartRange } from "./histogram.ts";
import type { TimeLimits } from "./histogram.ts";
import { messagePattern } from "./message-pattern.ts";

interface FailedSpan {
  traceId: string;
  spanId: string;
  service: string;
  name: string;
  time: bigint;
  endTime: bigint;
  statusMessage: string;
  attributes: string;
  events: string;
}

const MAX_FAILED_SPANS = 5000;
const MAX_OCCURRENCES = 50;

interface ErrorFilters extends TimeLimits {
  endedBefore?: number;
}

export function listFailures(
  db: Database,
  projectId: string,
  { from, to, endedBefore }: ErrorFilters,
) {
  return db
    .prepare<Record<string, unknown>, FailedSpan>(
      `SELECT
        trace_id AS traceId,
        span_id AS spanId,
        service,
        name,
        start_time_unix_nano AS time,
        end_time_unix_nano AS endTime,
        status_message AS statusMessage,
        attributes,
        events
      FROM spans AS failed
      WHERE project_id = @projectId
        AND status_code = 2
        AND start_time_unix_nano >= @from
        AND start_time_unix_nano < @to
        AND end_time_unix_nano < @endedBefore
        AND NOT EXISTS (
          SELECT 1
          FROM spans AS child
          WHERE child.project_id = failed.project_id
            AND child.trace_id = failed.trace_id
            AND child.parent_span_id = failed.span_id
            AND child.status_code = 2
        )
      ORDER BY start_time_unix_nano DESC
      LIMIT ${MAX_FAILED_SPANS}`,
    )
    .all({
      projectId,
      from: millisToNanos(from ?? 0),
      to: millisToNanos(to ?? Number.MAX_SAFE_INTEGER),
      endedBefore: millisToNanos(endedBefore ?? Number.MAX_SAFE_INTEGER),
    })
    .map(describeFailure);
}

export function listErrors(db: Database, projectId: string, { from, to }: TimeLimits) {
  const found = listFailures(db, projectId, { from, to });
  const newest = found[0];
  const oldest = found.at(-1);
  if (!newest || !oldest) return null;

  const range = smallChartRange(oldest.time, newest.time, { from, to });
  const groups = Map.groupBy(found, ({ id }) => id);
  return {
    ...range,
    isCut: found.length === MAX_FAILED_SPANS,
    errors: [...groups.values()].map((failures) => {
      const latest = failures[0]!;
      return {
        id: latest.id,
        type: latest.type,
        message: latest.message,
        stack: latest.stack,
        service: latest.service,
        operation: latest.name,
        count: failures.length,
        traceCount: new Set(failures.map(({ traceId }) => traceId)).size,
        firstSeen: String(failures.at(-1)!.time),
        lastSeen: String(latest.time),
        counts: countPerStep(
          failures.map(({ time }) => Number(time / NANOS_PER_MILLI)),
          range,
        ),
        occurrences: failures
          .slice(0, MAX_OCCURRENCES)
          .map(({ traceId, spanId, name, message, time }) => ({
            traceId,
            spanId,
            name,
            message,
            timeUnixNano: String(time),
          })),
      };
    }),
  };
}

function describeFailure({ statusMessage, events, ...span }: FailedSpan) {
  const attributes = JSON.parse(span.attributes) as KeyValueJson[];
  const exception = (JSON.parse(events) as Span_EventJson[]).find(
    ({ name }) => name === "exception",
  )?.attributes;
  const type =
    attributeText(exception, "exception.type") ||
    attributeText(attributes, "error.type") ||
    attributeText(attributes, "http.response.status_code") ||
    "Error";
  const message = attributeText(exception, "exception.message") || statusMessage;
  const parts = [span.service, type, message ? messagePattern(message) : span.name];
  return {
    ...span,
    id: groupId(parts),
    type,
    message,
    stack: attributeText(exception, "exception.stacktrace"),
  };
}
