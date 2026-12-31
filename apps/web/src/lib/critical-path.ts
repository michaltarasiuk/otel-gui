import type { SpanNode, SpanTree } from "./span-tree.ts";

export interface TimeSection {
  start: number;
  end: number;
}

interface NodeSection extends TimeSection {
  node: SpanNode;
}

const PRODUCER = 4;
const CONSUMER = 5;

/**
 * The parts of each span that decided how long the trace took, by span ID.
 *
 * Walks back from the end of the longest root, each time into the last child to finish.
 */
export function criticalPath(roots: SpanNode[]) {
  const sections = new Map<string, TimeSection[]>();
  if (roots.length === 0) return sections;

  const root = roots.reduce((longest, node) => (node.duration > longest.duration ? node : longest));
  const pending: NodeSection[] = [{ node: root, start: root.start, end: root.end }];
  for (let section = pending.pop(); section; section = pending.pop()) {
    const own: TimeSection[] = [];
    let time = section.end;
    for (const child of blockingChildren(section).toSorted((a, b) => b.end - a.end)) {
      if (child.end > time) continue;
      if (child.end < time) own.unshift({ start: child.end, end: time });
      pending.push(child);
      time = child.start;
    }
    if (section.start < time) own.unshift({ start: section.start, end: time });
    if (own.length > 0) sections.set(section.node.value, own);
  }
  return sections;
}

/** The critical sections of a span and everything below it, for a collapsed row. */
export function subtreeSections(sections: Map<string, TimeSection[]>, root: SpanNode) {
  const all: TimeSection[] = [];
  const pending = [root];
  for (let node = pending.pop(); node; node = pending.pop()) {
    for (const section of sections.get(node.value) ?? []) all.push(section);
    for (const child of node.children ?? []) pending.push(child);
  }
  return mergeSections(all);
}

/** Each service's share of the critical path, from 0 to 1, largest first. */
export function criticalShares({ nodes, criticalPath }: SpanTree) {
  const times = new Map<string, number>();
  let total = 0;
  for (const [spanId, sections] of criticalPath) {
    const service = nodes.get(spanId)?.span.service ?? "";
    for (const { start, end } of sections) {
      times.set(service, (times.get(service) ?? 0) + end - start);
      total += end - start;
    }
  }
  return [...times]
    .map(([service, time]) => ({ service, share: time / total }))
    .toSorted((a, b) => b.share - a.share);
}

/** Time a span spent on its own work, not waiting for its children. */
export function selfTime(node: SpanNode) {
  const waiting = mergeSections(blockingChildren({ node, start: node.start, end: node.end }));
  return waiting.reduce((time, { start, end }) => time - (end - start), node.duration);
}

/** The children a span waits for, cut to the given part of it. */
function blockingChildren({ node, start, end }: NodeSection): NodeSection[] {
  return (node.children ?? [])
    .filter((child) => !(node.span.kind === PRODUCER && child.span.kind === CONSUMER))
    .map((child) => ({
      node: child,
      start: Math.max(child.start, start),
      end: Math.min(child.end, end),
    }))
    .filter((child) => child.start < child.end);
}

function mergeSections(sections: TimeSection[]) {
  const merged: TimeSection[] = [];
  for (const { start, end } of sections.toSorted((a, b) => a.start - b.start)) {
    const last = merged.at(-1);
    if (last && start <= last.end) {
      last.end = Math.max(last.end, end);
    } else {
      merged.push({ start, end });
    }
  }
  return merged;
}
