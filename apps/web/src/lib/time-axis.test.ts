import { expect, test } from "vitest";
import type { TimeRange } from "./range.ts";
import { clockTicks } from "./time-axis.ts";

const NOON = new Date(2026, 0, 1, 12).getTime();

function labels(range: TimeRange, maxTicks: number) {
  return clockTicks(range, maxTicks).map(({ label }) => label);
}

test("picks round clock times", () => {
  expect(labels([NOON, NOON + 60_000], 5)).toEqual([
    "12:00:00",
    "12:00:15",
    "12:00:30",
    "12:00:45",
    "12:01:00",
  ]);
  expect(labels([NOON + 1, NOON + 7_200_000], 4)).toEqual(["12:30", "13:00", "13:30", "14:00"]);
});

test("never draws more than the wanted number of ticks", () => {
  expect(labels([0, Date.UTC(9999, 0)], 10).length).toBeLessThanOrEqual(11);
});

test("shows milliseconds or dates when they matter", () => {
  expect(labels([NOON, NOON + 20], 2)).toEqual(["12:00:00.000", "12:00:00.010", "12:00:00.020"]);
  expect(labels([NOON, NOON + 3 * 86_400_000], 3)).toEqual(["Jan 2", "Jan 3", "Jan 4"]);
});
