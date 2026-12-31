import { errorLabel } from "./attributes.ts";
import { formatDuration } from "./format.ts";
import type { SpanNode, SpanTree } from "./span-tree.ts";

export interface Hint {
  title: string;
  detail: string;
  target: string;
}

const MIN_SHARE = 0.05;
const MIN_GAP_SHARE = 0.1;
const MAX_HINTS_OF_A_KIND = 3;

export function findHints(tree: SpanTree): Hint[] {
  return [failures(tree), repeats(tree), sequences(tree), gaps(tree)].flatMap((hints) =>
    hints.slice(0, MAX_HINTS_OF_A_KIND),
  );
}

function failures({ nodes }: SpanTree) {
  const failed = [...nodes.values()].filter(({ span }) => errorLabel(span) !== null);
  const withFailedChild = new Set(failed.flatMap(parentsOf));
  return failed
    .filter((node) => !withFailedChild.has(node))
    .map((node) => {
      const hasFailedParent = parentsOf(node).some(({ span }) => errorLabel(span) !== null);
      return {
        title: hasFailedParent ? `${node.label} failed first` : `${node.label} failed`,
        detail: `In ${node.span.service}: ${errorLabel(node.span)}.${hasFailedParent ? " The spans above it failed too." : ""}`,
        target: node.value,
      };
    });
}

function repeats({ groups, duration }: SpanTree) {
  return [...groups.values()]
    .filter((group) => group.selfTime >= duration * MIN_SHARE)
    .toSorted((a, b) => b.selfTime - a.selfTime)
    .map((group) => ({
      title: `${group.label} ran ${group.children?.length} times`,
      detail: `${formatDuration(group.selfTime)} in total. One call for everything may be faster.`,
      target: group.value,
    }));
}

function sequences({ nodes, duration }: SpanTree) {
  return [...nodes.values()]
    .flatMap(({ children = [] }) => runsOf(children.filter((child) => isLong(child, duration))))
    .map((run) => ({ run, saving: added(run) - Math.max(...run.map((node) => node.duration)) }))
    .toSorted((a, b) => b.saving - a.saving)
    .map(({ run, saving }) => ({
      title: `${run.map(({ label }) => label).join(", ")} ran one after another`,
      detail: `If they don't need each other's results, running them together saves up to ${formatDuration(saving)}.`,
      target: run[0]!.value,
    }));
}

function gaps({ nodes, criticalPath, duration }: SpanTree) {
  return [...criticalPath]
    .flatMap(([spanId, sections]) => {
      const node = nodes.get(spanId);
      return node?.children ? sections.map(({ start, end }) => ({ node, time: end - start })) : [];
    })
    .filter(({ time }) => time >= duration * MIN_GAP_SHARE)
    .toSorted((a, b) => b.time - a.time)
    .map(({ node, time }) => ({
      title: `${formatDuration(time)} in ${node.label} that no span covers`,
      detail: "Its own code took this long, or a call in it isn't instrumented.",
      target: node.value,
    }));
}

function parentsOf(node: SpanNode) {
  const parent = node.parent?.isGroup ? node.parent.parent : node.parent;
  return parent ? [parent] : [];
}

function isLong(node: SpanNode, traceDuration: number) {
  return !node.isGroup && node.duration >= traceDuration * MIN_SHARE && !errorLabel(node.span);
}

function runsOf(nodes: SpanNode[]) {
  const runs: SpanNode[][] = [];
  for (const node of nodes.toSorted((a, b) => a.start - b.start)) {
    const run = runs.at(-1);
    const previous = run?.at(-1);
    if (run && previous && node.start >= previous.end) run.push(node);
    else runs.push([node]);
  }
  return runs.filter((run) => run.length > 1);
}

function added(nodes: SpanNode[]) {
  return nodes.reduce((total, { duration }) => total + duration, 0);
}
