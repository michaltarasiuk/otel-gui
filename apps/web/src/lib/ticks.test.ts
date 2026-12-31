import { expect, test } from "vitest";
import type { TimeRange } from "./range.ts";
import { roundStep, timeTicks } from "./ticks.ts";

function labels(range: TimeRange) {
  return timeTicks(range, roundStep(range, 5)).map(({ label }) => label);
}

test("puts ticks at round times, up to the end", () => {
  expect(labels([0, 900])).toEqual(["0 ms", "200 ms", "400 ms", "600 ms", "800 ms"]);
  expect(labels([0, 1000])).toEqual(["0 s", "0.2 s", "0.4 s", "0.6 s", "0.8 s", "1 s"]);
  expect(labels([0, 0.3])).toEqual(["0 µs", "100 µs", "200 µs", "300 µs"]);
  expect(labels([0, 0.0005])).toEqual(["0 ns", "100 ns", "200 ns", "300 ns", "400 ns", "500 ns"]);
});

test("starts at the first round time in the range", () => {
  expect(labels([150, 550])).toEqual(["200 ms", "300 ms", "400 ms", "500 ms"]);
});

test("tells close times apart far into a trace", () => {
  expect(labels([5000, 5000.03])).toEqual(["5 s", "5.00001 s", "5.00002 s", "5.00003 s"]);
});
