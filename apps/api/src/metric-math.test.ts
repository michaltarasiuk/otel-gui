import { expect, it } from "vitest";
import { changesOf, mergeBuckets, percentile, spreadOverSteps } from "./metric-math.ts";

function sample(time: number, value: number, startTime = 1000) {
  return { time, startTime, value, count: 0, min: null, max: null, bounds: [], counts: [] };
}

function changes(...args: Parameters<typeof changesOf>) {
  return changesOf(...args).map(({ value, seconds }) => [value, seconds]);
}

it("turns running totals into changes", () => {
  expect(changes([sample(2000, 10), sample(4000, 16)], false)).toEqual([
    [10, 1],
    [6, 2],
  ]);
});

it("skips the first total when nobody knows since when it counts", () => {
  expect(changes([sample(2000, 10, 0), sample(4000, 16, 0)], false)).toEqual([[6, 2]]);
});

it("starts again after a restart", () => {
  expect(changes([sample(2000, 10), sample(4000, 3, 3000)], false)).toEqual([
    [10, 1],
    [3, 1],
  ]);
});

it("takes changes that were sent as changes", () => {
  expect(changes([sample(2000, 10), sample(4000, 3, 2000)], true)).toEqual([
    [10, 1],
    [3, 2],
  ]);
});

it("subtracts buckets even when their bounds become coarser", () => {
  const before = { ...sample(2000, 0), count: 3, bounds: [1, 2, 4], counts: [1, 1, 1, 0] };
  const after = { ...sample(3000, 0), count: 5, bounds: [2, 4], counts: [3, 2, 0] };

  expect(changesOf([before, after], false).at(-1)?.counts).toEqual([1, 1, 0]);
});

it("matches bucket bounds that differ by a rounding error", () => {
  const before = {
    ...sample(2000, 0),
    count: 3,
    bounds: [1, 2.0000000000000004],
    counts: [0, 3, 0],
  };
  const after = { ...sample(3000, 0), count: 5, bounds: [2, 4], counts: [3, 2, 0] };

  expect(changesOf([before, after], false).at(-1)?.counts).toEqual([0, 2, 0]);
});

it("skips the first total when it counts since the moment it was sent", () => {
  expect(changes([sample(1000, 1e6), sample(2000, 1e6 + 4)], false)).toEqual([[4, 1]]);
});

it("spreads a change over the steps in which it happened", () => {
  const change = { ...sample(5000, 40), seconds: 4 };
  const spread = spreadOverSteps(change, { from: 0, to: 9000, step: 2000 }).map(
    ({ time, value }) => [time, value],
  );

  expect(spread).toEqual([
    [1000, 10],
    [2000, 20],
    [4000, 10],
  ]);
});

it("spreads only over the shown time when a process runs for a month", () => {
  const month = 30 * 24 * 60 * 60;
  const change = { ...sample(month * 1000, month), seconds: month };
  const range = { from: (month - 2) * 1000, to: (month - 1) * 1000, step: 1000 };

  expect(spreadOverSteps(change, range).map(({ time, value }) => [time, value])).toEqual([
    [range.from, expect.closeTo(1)],
  ]);
});

it("keeps two processes apart that write the same series", () => {
  const samples = [
    sample(2000, 10),
    sample(2500, 5, 1500),
    sample(3000, 20),
    sample(3500, 15, 1500),
  ];

  expect(changes(samples, false)).toEqual([
    [10, 1],
    [5, 1],
    [10, 1],
    [10, 1],
  ]);
});

it("finds percentiles inside a bucket", () => {
  const buckets = { bounds: [10, 20], counts: [50, 50, 0] };

  expect(percentile(buckets, 0.5, null, null)).toBe(10);
  expect(percentile(buckets, 0.75, null, null)).toBe(15);
  expect(percentile(buckets, 0.99, 0, 12)).toBe(12);
  expect(percentile({ bounds: [10], counts: [0, 4] }, 0.5, null, 30)).toBe(20);
  expect(percentile({ bounds: [], counts: [] }, 0.5, null, null)).toBeNull();
});

it("adds up buckets with different bounds", () => {
  const merged = mergeBuckets([
    { bounds: [1, 4], counts: [1, 2, 3] },
    { bounds: [2, 4], counts: [10, 20, 30] },
  ]);

  expect(merged).toEqual({ bounds: [1, 2, 4], counts: [1, 10, 22, 33] });
});
