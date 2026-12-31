import { TIME_STEPS } from "./constants.ts";

const MAX_BUCKETS = 90;
const MIN_RANGE = 60_000;

export const NANOS_PER_MILLI = 1_000_000n;

const MAX_NANOS = 2n ** 63n - 1n;

export function millisToNanos(millis: number) {
  const whole = BigInt(Math.trunc(millis)) * NANOS_PER_MILLI;
  const nanos = whole + BigInt(Math.round((millis % 1) * Number(NANOS_PER_MILLI)));
  return nanos > MAX_NANOS ? MAX_NANOS : nanos;
}

export function histogramRange(
  first: bigint,
  last: bigint,
  limits: { from?: number; to?: number },
  minStep = 0,
) {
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
