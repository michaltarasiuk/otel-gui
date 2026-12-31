import { expect, test } from "vitest";
import { countNew } from "./new-traces.ts";

function histogram(step: number, ...counts: number[]) {
  const buckets = counts.map((traces, i) => ({ start: i * step, traces, failed: 0 }));
  return { from: 0, to: counts.length * step, step, buckets };
}

test("counts traces that arrived, not those that left the time range", () => {
  expect(countNew(histogram(10, 5, 2), histogram(10, 0, 4, 3))).toBe(5);
});

test("compares totals when the steps differ", () => {
  expect(countNew(histogram(10, 5, 2), histogram(20, 9))).toBe(2);
  expect(countNew(null, histogram(20, 9))).toBe(9);
});
