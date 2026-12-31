import { DURATION_UNITS } from "./format.ts";

const ROUND_STEPS = [1, 2, 5, 10];
const ROUNDING_TOLERANCE = 1e-9;

/** Round times from `start` to `end`, all in one unit, with `maxSteps` gaps at most. */
export function timeTicks([start, end]: [number, number], maxSteps: number) {
  const smallestStep = (end - start) / maxSteps;
  const magnitude = 10 ** Math.floor(Math.log10(smallestStep));
  const step = magnitude * (ROUND_STEPS.find((round) => round * magnitude >= smallestStep) ?? 10);
  const unit = DURATION_UNITS.find(({ milliseconds }) => end >= milliseconds) ?? {
    name: "ns",
    milliseconds: 0.000001,
  };

  // The tolerance covers divisions such as 0.3 / 0.1, which gives 2.9999999999999996.
  const first = Math.ceil(start / step - ROUNDING_TOLERANCE);
  const count = Math.floor(end / step + ROUNDING_TOLERANCE) - first + 1;
  return Array.from({ length: count }, (_, index) => {
    const time = (first + index) * step;
    return { time, label: `${Number((time / unit.milliseconds).toPrecision(6))} ${unit.name}` };
  });
}
