import { DURATION_UNITS } from "./format.ts";
import type { TimeRange } from "./range.ts";

const ROUND_STEPS = [1, 2, 5, 10];
const NANOSECONDS = { name: "ns", milliseconds: 0.000001 };
const ROUNDING_TOLERANCE = 1e-9;

/** A round amount of time that splits the range into `maxSteps` parts at most. */
export function roundStep([start, end]: TimeRange, maxSteps: number) {
  const smallest = (end - start) / maxSteps;
  const magnitude = 10 ** Math.floor(Math.log10(smallest));
  return magnitude * (ROUND_STEPS.find((round) => round * magnitude >= smallest) ?? 10);
}

/** Every multiple of `step` in the range. */
export function timesIn([start, end]: TimeRange, step: number) {
  // The tolerance covers divisions such as 0.3 / 0.1, which gives 2.9999999999999996.
  const first = Math.ceil(start / step - ROUNDING_TOLERANCE);
  const count = Math.floor(end / step + ROUNDING_TOLERANCE) - first + 1;
  return Array.from({ length: count }, (_, index) => (first + index) * step);
}

/** Times to label, all in one unit. */
export function timeTicks(range: TimeRange, step: number) {
  const unit = DURATION_UNITS.find(({ milliseconds }) => range[1] >= milliseconds) ?? NANOSECONDS;
  const decimals = Math.max(0, -Math.floor(Math.log10(step / unit.milliseconds)));
  return timesIn(range, step).map((time) => ({
    time,
    label: `${Number((time / unit.milliseconds).toFixed(decimals))} ${unit.name}`,
  }));
}
