import { criticalPath } from "./critical-path.ts";
import type { TimeSection } from "./critical-path.ts";
import { nanosToMillis } from "./format.ts";
import type { Span } from "./queries.ts";

export interface SpanNode {
  value: string;
  label: string;
  /** Milliseconds from the start of the trace. */
  start: number;
  end: number;
  duration: number;
  children?: SpanNode[];
  span: Span;
  /** The span names a parent, but is shown at the top level. */
  hasMissingParent: boolean;
}

export interface SpanTree {
  roots: SpanNode[];
  nodes: Map<string, SpanNode>;
  duration: number;
  criticalPath: Map<string, TimeSection[]>;
}

export function buildSpanTree(spans: Span[]): SpanTree {
  const traceStart = spans
    .map((span) => BigInt(span.startTimeUnixNano))
    .reduce((earliest, start) => (start < earliest ? start : earliest));

  const sorted = spans
    .map((span) => toNode(span, traceStart))
    .toSorted((a, b) => a.start - b.start);
  const nodes = new Map(sorted.map((node) => [node.value, node]));

  const childrenOf = Map.groupBy(sorted, ({ span }) =>
    span.parentSpanId !== null && nodes.has(span.parentSpanId) ? span.parentSpanId : null,
  );
  const roots: SpanNode[] = [];
  const placed = new Set<SpanNode>();

  // Whatever is still unplaced after the real roots has parents that form a loop.
  for (const root of [...(childrenOf.get(null) ?? []), ...sorted]) {
    if (placed.has(root)) continue;
    root.hasMissingParent = root.span.parentSpanId !== null;
    roots.push(root);
    placed.add(root);

    const pending = [root];
    for (let node = pending.pop(); node; node = pending.pop()) {
      const children = childrenOf.get(node.value)?.filter((child) => !placed.has(child)) ?? [];
      if (children.length > 0) node.children = children;
      for (const child of children) {
        placed.add(child);
        pending.push(child);
      }
    }
  }

  return {
    roots: roots.toSorted((a, b) => a.start - b.start),
    criticalPath: criticalPath(roots),
    nodes,
    duration: sorted.reduce((end, node) => Math.max(end, node.end), 0),
  };
}

function toNode(span: Span, traceStart: bigint): SpanNode {
  const start = BigInt(span.startTimeUnixNano);
  const reportedEnd = BigInt(span.endTimeUnixNano);
  const end = reportedEnd > start ? reportedEnd : start;
  return {
    value: span.spanId,
    label: span.name,
    start: nanosToMillis(start - traceStart),
    end: nanosToMillis(end - traceStart),
    duration: nanosToMillis(end - start),
    span,
    hasMissingParent: false,
  };
}
