import type { TraceHistogram } from "./queries.ts";

export function countNew(paused: TraceHistogram | undefined, live: TraceHistogram | undefined) {
  if (!live) return 0;
  const isSameScale = paused?.step === live.step;
  const known = new Map(paused?.buckets.map(({ start, traces }) => [start, traces]));
  const added = isSameScale
    ? live.buckets.map(({ start, traces }) => Math.max(traces - (known.get(start) ?? 0), 0))
    : [Math.max(total(live) - total(paused), 0)];
  return added.reduce((sum, count) => sum + count, 0);
}

function total(histogram: TraceHistogram | undefined) {
  return histogram?.buckets.reduce((sum, { traces }) => sum + traces, 0) ?? 0;
}
