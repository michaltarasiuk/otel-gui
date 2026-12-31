import { errorLabel, formatAttribute } from "./attributes.ts";
import type { Attribute } from "./attributes.ts";
import type { Span } from "./queries.ts";
import { ancestorsOf } from "./rows.ts";
import type { SpanNode, SpanTree } from "./span-tree.ts";

const SLOWEST_SHARE = 0.1;

export interface QuickFilters {
  critical: Set<SpanNode>;
  errors: Set<SpanNode>;
  slowest: Set<SpanNode>;
}

export type QuickFilter = keyof QuickFilters;

export function quickFilters({ nodes, criticalPath }: SpanTree): QuickFilters {
  const spans = [...nodes.values()];
  return {
    critical: new Set(spans.filter(({ value }) => criticalPath.has(value))),
    errors: new Set(spans.filter(({ span }) => errorLabel(span) !== null)),
    slowest: new Set(
      spans
        .toSorted((a, b) => b.selfTime - a.selfTime)
        .slice(0, Math.ceil(spans.length * SLOWEST_SHARE)),
    ),
  };
}

export function searchTexts({ nodes }: SpanTree) {
  return new Map([...nodes.values()].map((node) => [node, searchText(node.span)]));
}

export function findSpans(texts: Map<SpanNode, string>, query: string) {
  const words = query.toLowerCase().split(/\s+/);
  const found = [...texts].filter(([, text]) => words.every((word) => text.includes(word)));
  return new Set(found.map(([node]) => node));
}

export function rowsInOrder(roots: SpanNode[]) {
  const rows: SpanNode[] = [];
  const pending = roots.toReversed();
  for (let node = pending.pop(); node; node = pending.pop()) {
    rows.push(node);
    for (const child of node.children?.toReversed() ?? []) pending.push(child);
  }
  return rows;
}

export function rowsAbove(nodes: Iterable<SpanNode>) {
  const above = new Set<SpanNode>();
  for (const node of nodes) {
    for (const ancestor of ancestorsOf(node)) above.add(ancestor);
  }
  return above;
}

export function pruneRows(roots: SpanNode[], shown: Set<SpanNode>): SpanNode[] {
  return roots
    .filter((node) => shown.has(node))
    .map((node) => {
      const children = pruneRows(node.children ?? [], shown);
      return { ...node, children: children.length > 0 ? children : undefined };
    });
}

function searchText({ name, service, spanId, statusMessage, attributes }: Span) {
  return [name, service, spanId, statusMessage, ...attributes.map(attributeText)]
    .join("\n")
    .toLowerCase();
}

function attributeText({ key, value }: Attribute) {
  return `${key}=${formatAttribute(value)}`;
}

export function commonSpans(tree: SpanTree, sets: Set<SpanNode>[]) {
  if (sets.length === 0) return null;
  return new Set(
    rowsInOrder(tree.roots).filter((node) => !node.isGroup && sets.every((set) => set.has(node))),
  );
}
