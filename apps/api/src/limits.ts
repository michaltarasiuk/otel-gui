import type { Database } from "better-sqlite3";
import * as z from "zod";
import { IS_ENTRY } from "./calls.ts";
import { NANOS_PER_MILLI } from "./histogram.ts";
import { IS_DATABASE_CALL } from "./service-map.ts";

const MAX_CALLS = 10_000;
const MEASURES = ["duration", "queries", "errors"] as const;

const Maximum = z.number().nonnegative().optional();

export const Limits = z.object({
  limits: z.array(
    z.strictObject({
      operation: z.string(),
      service: z.string().optional(),
      maxDuration: Maximum,
      maxQueries: Maximum,
      maxErrors: Maximum,
    }),
  ),
});

type Limit = z.infer<typeof Limits>["limits"][number];
type Measure = (typeof MEASURES)[number];

interface EntrySpan {
  traceId: string;
  spanId: string;
  durationNano: bigint;
}

interface TraceSpan {
  traceId: string;
  spanId: string;
  parentSpanId: string | null;
  isQuery: bigint;
  isError: bigint;
}

export function checkLimits(db: Database, projectId: string, limits: Limit[]) {
  return limits.map((limit) => {
    const { operation, service } = limit;
    const calls = measureCalls(db, projectId, limit);
    const maxima = {
      duration: limit.maxDuration,
      queries: limit.maxQueries,
      errors: limit.maxErrors,
    };
    return {
      operation,
      service,
      calls: calls.length,
      isCut: calls.length === MAX_CALLS,
      broken: MEASURES.flatMap((measure) => {
        const max = maxima[measure];
        const worst = highest(calls, measure);
        return max !== undefined && worst && worst[measure] > max
          ? [{ measure, max, value: worst[measure], traceId: worst.traceId }]
          : [];
      }),
    };
  });
}

function measureCalls(db: Database, projectId: string, { operation, service }: Limit) {
  const parameters = { projectId, operation, service };
  const entriesSql = `
    SELECT trace_id, span_id, end_time_unix_nano - start_time_unix_nano AS duration
    FROM spans
    WHERE project_id = @projectId
      AND ${IS_ENTRY}
      AND name = @operation
      ${service === undefined ? "" : "AND service = @service"}
    ORDER BY start_time_unix_nano DESC
    LIMIT ${MAX_CALLS}`;
  const entries = db
    .prepare<Record<string, unknown>, EntrySpan>(
      `SELECT trace_id AS traceId, span_id AS spanId, duration AS durationNano FROM (${entriesSql})`,
    )
    .all(parameters);
  const spans = db
    .prepare<Record<string, unknown>, TraceSpan>(
      `SELECT
        trace_id AS traceId,
        span_id AS spanId,
        parent_span_id AS parentSpanId,
        ${IS_DATABASE_CALL} AS isQuery,
        status_code = 2 AS isError
      FROM spans
      WHERE project_id = @projectId AND trace_id IN (SELECT trace_id FROM (${entriesSql}))`,
    )
    .all(parameters);
  const spansOf = new Map(spans.map((span) => [`${span.traceId} ${span.spanId}`, span]));
  const childrenOf = Map.groupBy(spans, (span) => `${span.traceId} ${span.parentSpanId}`);

  return entries.map(({ traceId, spanId, durationNano }) => {
    const below = new Set([spansOf.get(`${traceId} ${spanId}`)!]);
    for (const span of below) {
      for (const child of childrenOf.get(`${traceId} ${span.spanId}`) ?? []) below.add(child);
    }
    return {
      traceId,
      duration: Number(durationNano) / Number(NANOS_PER_MILLI),
      queries: [...below].filter(({ isQuery }) => isQuery > 0n).length,
      errors: [...below].filter(({ isError }) => isError > 0n).length,
    };
  });
}

function highest<Call extends Record<Measure, number>>(calls: Call[], measure: Measure) {
  return calls.toSorted((a, b) => b[measure] - a[measure])[0];
}
