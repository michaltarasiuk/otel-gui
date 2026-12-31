import { TIME_STEPS } from "./constants.ts";

const MAX_BUCKETS = 90;
const MIN_RANGE = 60_000;
const MAX_SMALL_BUCKETS = 40;

export interface TimeLimits {
  from?: number;
  to?: number;
}

interface SteppedRange {
  from: number;
  to: number;
  step: number;
}

export const NANOS_PER_MILLI = 1_000_000n;

const MAX_NANOS = 2n ** 63n - 1n;

export function millisToNanos(millis: number) {
  const whole = BigInt(Math.trunc(millis)) * NANOS_PER_MILLI;
  const nanos = whole + BigInt(Math.round((millis % 1) * Number(NANOS_PER_MILLI)));
  return nanos > MAX_NANOS ? MAX_NANOS : nanos;
}

export function histogramRange(first: bigint, last: bigint, limits: TimeLimits, minStep = 0) {
  const newest = Math.max(Number(last / NANOS_PER_MILLI), limits.from ?? 0);
  const end = limits.to === undefined ? newest : limits.to - 1;
  const start = limits.from ?? Math.min(Number(first / NANOS_PER_MILLI), end - MIN_RANGE);
  const step =
    TIME_STEPS.find(
      (candidate) => candidate >= minStep && (end - start) / candidate < MAX_BUCKETS,
    ) ?? TIME_STEPS.at(-1)!;
  return {
    from: Math.floor(start / step) * step,
    to: (Math.floor(end / step) + 1) * step,
    step,
  };
}

export function smallChartRange(first: bigint, last: bigint, limits: TimeLimits) {
  const { from, to } = histogramRange(first, last, limits);
  return histogramRange(first, last, limits, (to - from) / MAX_SMALL_BUCKETS);
}

export function countPerStep(times: number[], range: SteppedRange) {
  const counts = emptySteps(range, 0);
  for (const time of times) counts[Math.floor((time - range.from) / range.step)]! += 1;
  return counts;
}

export function emptySteps<Value>({ from, to, step }: SteppedRange, value: Value) {
  return Array.from({ length: Math.round((to - from) / step) }, () => value);
}
