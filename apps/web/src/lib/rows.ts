import type { SpanNode, SpanTree } from "./span-tree.ts";

export function findRow({ nodes, groups }: SpanTree, value: string | null) {
  return value === null ? undefined : (nodes.get(value) ?? groups.get(value));
}

export function ancestorsOf(node: SpanNode | undefined) {
  const ancestors: SpanNode[] = [];
  for (let parent = node?.parent; parent; parent = parent.parent) ancestors.push(parent);
  return ancestors;
}

/**
 * Whether a row shows its children. Spans start open and groups start closed, and `toggled`
 * holds the rows that were changed. That way spans that arrive late show up open.
 */
export function isOpen({ value, isGroup }: SpanNode, toggled: Set<string>) {
  return isGroup === toggled.has(value);
}

/** Opens everything above a row. */
export function reveal(node: SpanNode | undefined, toggled: Set<string>) {
  const closed = ancestorsOf(node).filter((ancestor) => !isOpen(ancestor, toggled));
  return closed.length === 0
    ? toggled
    : toggled.symmetricDifference(new Set(closed.map(({ value }) => value)));
}

export function branchesOf({ nodes, groups }: SpanTree) {
  return [...nodes.values(), ...groups.values()].filter(({ children }) => children);
}
