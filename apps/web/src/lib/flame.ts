import { rowsInOrder } from "./search.ts";
import type { SpanNode } from "./span-tree.ts";

export interface FlameBar {
  node: SpanNode;
  row: number;
}

export function flameBars(roots: SpanNode[]) {
  const bars: FlameBar[] = [];
  const rowOf = new Map<string, number>();
  const placed: SpanNode[][] = [];

  for (const node of rowsInOrder(roots)) {
    if (node.isGroup) continue;
    const parent = node.parent?.isGroup ? node.parent.parent : node.parent;
    let row = parent ? (rowOf.get(parent.value) ?? 0) + 1 : 0;
    while (!insert((placed[row] ??= []), node)) row += 1;
    rowOf.set(node.value, row);
    bars.push({ node, row });
  }
  return bars.toSorted((a, b) => a.node.start - b.node.start);
}

function insert(row: SpanNode[], node: SpanNode) {
  let low = 0;
  let high = row.length;
  while (low < high) {
    const middle = (low + high) >>> 1;
    if (row[middle]!.start <= node.start) low = middle + 1;
    else high = middle;
  }
  const before = row[low - 1];
  const after = row[low];
  const isFree = (!before || before.end <= node.start) && (!after || node.end <= after.start);
  if (isFree) row.splice(low, 0, node);
  return isFree;
}
