import { isException } from "./attributes.ts";
import { criticalPath, selfTime } from "./critical-path.ts";
import type { TimeSection } from "./critical-path.ts";
import { groupRepeats } from "./repeats.ts";
import { formatName, nanosToMillis } from "./format.ts";
import type { Span } from "./queries.ts";

export interface SpanNode {
  value: string;
  label: string;
  start: number;
  end: number;
  duration: number;
  children?: SpanNode[];
  parent: SpanNode | null;
  span: Span;
  selfTime: number;
  events: SpanEventMark[];
  isGroup: boolean;
  hasMissingParent: boolean;
}

export interface SpanEventMark {
  name: string;
  time: number;
}

export interface SpanTree {
  roots: SpanNode[];
  nodes: Map<string, SpanNode>;
  groups: Map<string, SpanNode>;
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

  const roots = linkSpans(sorted, nodes);

  for (const node of sorted) node.selfTime = selfTime(node);
  const critical = criticalPath(roots);

  const groups = groupChildren(sorted);

  return {
    roots: roots.toSorted((a, b) => a.start - b.start),
    criticalPath: critical,
    nodes,
    groups,
    duration: sorted.reduce((end, node) => Math.max(end, node.end), 0),
  };
}

function linkSpans(sorted: SpanNode[], nodes: Map<string, SpanNode>) {
  const childrenOf = Map.groupBy(sorted, ({ span }) =>
    span.parentSpanId !== null && nodes.has(span.parentSpanId) ? span.parentSpanId : null,
  );
  const roots: SpanNode[] = [];
  const placed = new Set<SpanNode>();

  function placeRoot(root: SpanNode) {
    roots.push(root);
    placed.add(root);

    const pending = [root];
    for (let node = pending.pop(); node; node = pending.pop()) {
      const children = childrenOf.get(node.value)?.filter((child) => !placed.has(child)) ?? [];
      if (children.length > 0) node.children = children;
      for (const child of children) {
        child.parent = node;
        placed.add(child);
        pending.push(child);
      }
    }
  }

  for (const root of childrenOf.get(null) ?? []) {
    root.hasMissingParent = root.span.parentSpanId !== null;
    placeRoot(root);
  }
  for (const node of sorted) {
    const isInParentLoop = !placed.has(node);
    if (isInParentLoop) placeRoot(node);
  }
  return roots;
}

function groupChildren(nodes: SpanNode[]) {
  const groups = new Map<string, SpanNode>();
  for (const node of nodes) {
    node.children = node.children && groupRepeats(node.children);
    for (const child of node.children ?? []) {
      if (child.isGroup) groups.set(child.value, child);
    }
  }
  return groups;
}

function toNode(span: Span, traceStart: bigint): SpanNode {
  const start = BigInt(span.startTimeUnixNano);
  const reportedEnd = BigInt(span.endTimeUnixNano);
  const end = reportedEnd > start ? reportedEnd : start;
  return {
    value: span.spanId,
    label: formatName(span.name),
    start: nanosToMillis(start - traceStart),
    end: nanosToMillis(end - traceStart),
    duration: nanosToMillis(end - start),
    parent: null,
    span,
    selfTime: 0,
    events: span.events
      .filter((event) => !isException(event))
      .map(({ name = "", timeUnixNano }) => ({
        name,
        time: nanosToMillis(BigInt(timeUnixNano ?? 0) - traceStart),
      })),
    isGroup: false,
    hasMissingParent: false,
  };
}
