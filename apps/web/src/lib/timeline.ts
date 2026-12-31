export interface TimelineBucket {
  start: number;
  counts: number[];
}

export interface Timeline {
  from: number;
  to: number;
  step: number;
  buckets: TimelineBucket[];
}

export function countNew(paused: Timeline | null | undefined, live: Timeline | null | undefined) {
  if (!live) return 0;
  const isSameScale = paused?.step === live.step;
  const known = new Map(paused?.buckets.map(({ start, counts }) => [start, sum(counts)]));
  const added = isSameScale
    ? live.buckets.map(({ start, counts }) => Math.max(sum(counts) - (known.get(start) ?? 0), 0))
    : [Math.max(total(live) - total(paused), 0)];
  return sum(added);
}

export function sum(counts: number[]) {
  return counts.reduce((result, count) => result + count, 0);
}

function total(timeline: Timeline | null | undefined) {
  return sum(timeline?.buckets.flatMap(({ counts }) => counts) ?? []);
}
