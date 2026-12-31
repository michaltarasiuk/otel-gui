import { errorLabel } from "./attributes.ts";
import type { SpanNode } from "./span-tree.ts";

export interface Operation {
  id: string;
  name: string;
  service: string;
  calls: number;
  total: number;
  self: number;
  average: number;
  errors: number;
  slowest: SpanNode;
  spans: Set<SpanNode>;
}

export function summarizeOperations(nodes: SpanNode[]) {
  const groups = Map.groupBy(nodes, ({ span }) => JSON.stringify([span.service, span.name]));
  return [...groups].map(([id, spans]): Operation => {
    const slowest = spans.reduce((a, b) => (b.duration > a.duration ? b : a));
    const total = spans.reduce((sum, { duration }) => sum + duration, 0);
    return {
      id,
      name: slowest.span.name,
      service: slowest.span.service,
      calls: spans.length,
      total,
      self: spans.reduce((sum, { selfTime }) => sum + selfTime, 0),
      average: total / spans.length,
      errors: spans.filter(({ span }) => errorLabel(span) !== null).length,
      slowest,
      spans: new Set(spans),
    };
  });
}
