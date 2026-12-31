import { summarizeOperations } from "./operations.ts";
import type { Operation } from "./operations.ts";
import type { SpanTree } from "./span-tree.ts";

export interface OperationChange {
  id: string;
  name: string;
  service: string;
  first?: Operation;
  second?: Operation;
  change: number;
}

export function compareOperations(first: SpanTree, second: SpanTree): OperationChange[] {
  const firstOf = operationsOf(first);
  const secondOf = operationsOf(second);
  return [...new Set([...firstOf.keys(), ...secondOf.keys()])]
    .map((id) => {
      const before = firstOf.get(id);
      const after = secondOf.get(id);
      const { name, service } = (before ?? after)!;
      const change = (after?.self ?? 0) - (before?.self ?? 0);
      return { id, name, service, first: before, second: after, change };
    })
    .toSorted((a, b) => Math.abs(b.change) - Math.abs(a.change));
}

function operationsOf({ nodes }: SpanTree) {
  return new Map(
    summarizeOperations([...nodes.values()]).map((operation) => [operation.id, operation]),
  );
}
