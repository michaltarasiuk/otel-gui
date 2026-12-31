import { expect, test } from "vitest";
import { MIN_RANGE_MS, moveRange, rangeAround, zoomRange } from "./range.ts";
import type { TimeRange } from "./range.ts";

const FULL: TimeRange = [0, 100];

test("zooms around a point", () => {
  expect(zoomRange(FULL, 0.5, 0.5, FULL)).toEqual([25, 75]);
  expect(zoomRange(FULL, 0.5, 0, FULL)).toEqual([0, 50]);
  expect(zoomRange([20, 40], 2, 1, FULL)).toEqual([0, 40]);
});

test("stays inside the trace", () => {
  expect(zoomRange([80, 100], 2, 0, FULL)).toEqual([60, 100]);
  expect(zoomRange([20, 80], 10, 0.5, FULL)).toEqual(FULL);
  expect(moveRange([80, 90], 5, FULL)).toEqual([90, 100]);
  expect(moveRange([10, 20], -5, FULL)).toEqual([0, 10]);
});

test("shows a span with some space around it", () => {
  expect(rangeAround([40, 48], FULL)).toEqual([39, 49]);
  expect(rangeAround([0, 8], FULL)).toEqual([0, 10]);
  expect(rangeAround(FULL, FULL)).toEqual(FULL);
});

test("stops zooming in at the smallest range", () => {
  const [start, end] = zoomRange([0, 1], 0, 0, FULL);

  expect(end - start).toBe(MIN_RANGE_MS);
});
