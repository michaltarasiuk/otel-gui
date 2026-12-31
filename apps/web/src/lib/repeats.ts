import { errorLabel } from "./attributes.ts";
import type { SpanNode } from "./span-tree.ts";

const MIN_REPEATS = 3;

/**
 * Puts calls that a span repeated under one row, which exposes N+1 queries.
 *
 * Failed calls and calls with children keep their own rows.
 */
export function groupRepeats(siblings: SpanNode[]) {
  const calls = Map.groupBy(siblings, (node) =>
    node.children || errorLabel(node.span) !== null
      ? node.value
      : JSON.stringify([node.span.service, node.span.kind, node.label]),
  );
  return [...calls.values()].flatMap((repeats) =>
    repeats.length < MIN_REPEATS ? repeats : toGroup(repeats),
  );
}

function toGroup(repeats: SpanNode[]): SpanNode[] {
  const [first] = repeats;
  if (!first) return [];

  const end = Math.max(...repeats.map((node) => node.end));
  const group: SpanNode = {
    ...first,
    value: `repeats-${first.value}`,
    end,
    duration: end - first.start,
    children: repeats,
    selfTime: repeats.reduce((total, node) => total + node.selfTime, 0),
    events: repeats.flatMap((node) => node.events),
    isGroup: true,
  };
  for (const node of repeats) node.parent = group;
  return [group];
}
