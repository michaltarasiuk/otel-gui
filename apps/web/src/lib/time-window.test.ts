import { expect, test } from "vitest";
import { parseTimeWindow, timeLimits } from "./time-window.ts";

test("reads a time range from the address", () => {
  expect(parseTimeWindow({ last: "5m", from: 1, to: 2 })).toEqual({ last: "5m" });
  expect(parseTimeWindow({ from: 1, to: 2 })).toEqual({ from: 1, to: 2 });
  expect(parseTimeWindow({ from: 2, to: 1 })).toEqual({});
  expect(parseTimeWindow({ from: -5, to: 100 })).toEqual({});
  expect(parseTimeWindow({ from: 0, to: Number.MAX_SAFE_INTEGER })).toEqual({});
  expect(parseTimeWindow({ last: "2 years", from: "1" })).toEqual({});
});

test("moves a recent range with the clock", () => {
  expect(timeLimits({ last: "5m" }, 1_000_000)).toEqual({ from: "700000", to: "1000000" });
  expect(timeLimits({ from: 1, to: 2 })).toEqual({ from: "1", to: "2" });
  expect(timeLimits({})).toEqual({ from: undefined, to: undefined });
});
