import { expect, test } from "vitest";
import { countNew } from "./timeline.ts";

function timeline(step: number, ...counts: number[]) {
  const buckets = counts.map((traces, i) => ({ start: i * step, counts: [traces] }));
  return { from: 0, to: counts.length * step, step, buckets };
}

test("counts traces that arrived, not those that left the time range", () => {
  expect(countNew(timeline(10, 5, 2), timeline(10, 0, 4, 3))).toBe(5);
});

test("compares totals when the steps differ", () => {
  expect(countNew(timeline(10, 5, 2), timeline(20, 9))).toBe(2);
  expect(countNew(null, timeline(20, 9))).toBe(9);
});
