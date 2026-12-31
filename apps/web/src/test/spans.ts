import type { Span } from "../lib/queries.ts";

const TRACE_START = 1_000_000_000_000_000_000n;

/** A span from `start` to `end`, in milliseconds from the start of the trace. */
export function testSpan(
  spanId: string,
  parentSpanId: string | null,
  start: number,
  end: number,
  fields: Partial<Span> = {},
): Span {
  return {
    traceId: "trace",
    spanId,
    parentSpanId,
    service: "service",
    name: spanId,
    kind: 1,
    startTimeUnixNano: String(TRACE_START + BigInt(start * 1_000_000)),
    endTimeUnixNano: String(TRACE_START + BigInt(end * 1_000_000)),
    statusCode: 0,
    statusMessage: "",
    scopeName: "",
    scopeVersion: "",
    attributes: [],
    events: [],
    links: [],
    resourceAttributes: [],
    ...fields,
  };
}
