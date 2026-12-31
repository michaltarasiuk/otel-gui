import { attributeText } from "./attributes.ts";
import type { getSpans } from "./db.ts";
import { NANOS_PER_MILLI } from "./histogram.ts";

type Span = ReturnType<typeof getSpans>[number];

const ERROR = 2;
const MIN_REPEATS = 3;
const MAX_LINES = 500;

export function traceOutline(spans: Span[]) {
  const ids = new Set(spans.map(({ spanId }) => spanId));
  const childrenOf = Map.groupBy(spans, ({ parentSpanId }) =>
    parentSpanId !== null && ids.has(parentSpanId) ? parentSpanId : null,
  );
  const traceStart = BigInt(spans[0]?.startTimeUnixNano ?? 0);
  const lines: string[] = [];
  const pending = toEntries(childrenOf.get(null) ?? [], 0);

  for (let entry = pending.pop(); entry; entry = pending.pop()) {
    lines.push(describe(entry.repeats, entry.level, traceStart));
    const [span] = entry.repeats;
    if (entry.repeats.length === 1 && span) {
      pending.push(...toEntries(childrenOf.get(span.spanId) ?? [], entry.level + 1));
    }
  }

  function toEntries(siblings: Span[], level: number) {
    const groups = Map.groupBy(siblings, (span) =>
      childrenOf.has(span.spanId) || span.statusCode === ERROR
        ? span.spanId
        : JSON.stringify([span.service, span.name]),
    );
    return [...groups.values()]
      .flatMap((repeats) =>
        repeats.length < MIN_REPEATS ? repeats.map((span) => [span]) : [repeats],
      )
      .map((repeats) => ({ repeats, level }))
      .toReversed();
  }

  const hidden = lines.length - MAX_LINES;
  return [
    ...lines.slice(0, MAX_LINES),
    ...(hidden > 0 ? [`${hidden} more lines are left out`] : []),
  ].join("\n");
}

function describe(repeats: Span[], level: number, traceStart: bigint) {
  const span = repeats[0]!;
  const start = millis(BigInt(span.startTimeUnixNano) - traceStart);
  const total = repeats.reduce(
    (sum, { startTimeUnixNano, endTimeUnixNano }) =>
      sum + BigInt(endTimeUnixNano) - BigInt(startTimeUnixNano),
    0n,
  );
  const parts = [
    `${"  ".repeat(level)}${span.name}`,
    span.service,
    `at ${start} ms`,
    repeats.length === 1
      ? `took ${millis(total)} ms`
      : `ran ${repeats.length} times, ${millis(total)} ms in total`,
    `span ${span.spanId}`,
  ];
  if (span.statusCode === ERROR) parts.push(`FAILED ${reasonOf(span)}`.trim());
  return parts.join(" | ");
}

function reasonOf({ attributes, events, statusMessage }: Span) {
  const exception = events.find(({ name }) => name === "exception")?.attributes;
  const type =
    attributeText(exception, "exception.type") ||
    attributeText(attributes, "error.type") ||
    attributeText(attributes, "http.response.status_code");
  const message = attributeText(exception, "exception.message") || statusMessage;
  return [type, message].filter(Boolean).join(": ");
}

function millis(nanos: bigint) {
  return Math.round((Number(nanos) / Number(NANOS_PER_MILLI)) * 100) / 100;
}
