import { TIME_STEPS } from "./constants.ts";

const MAX_BUCKETS = 90;
const MIN_RANGE = 60_000;

export const NANOS_PER_MILLI = 1_000_000n;

export function histogramRange(
  first: bigint,
  last: bigint,
  limits: { from?: number; to?: number },
) {
  const end = limits.to === undefined ? Number(last / NANOS_PER_MILLI) : limits.to - 1;
  const start = limits.from ?? Math.min(Number(first / NANOS_PER_MILLI), end - MIN_RANGE);
  const step =
    TIME_STEPS.find((candidate) => (end - start) / candidate < MAX_BUCKETS) ?? TIME_STEPS.at(-1)!;
  return {
    from: Math.floor(start / step) * step,
    to: (Math.floor(end / step) + 1) * step,
    step,
  };
}
