import { expect, test } from "vitest";
import { formatDuration, formatRecentTime } from "./format.ts";

test.each([
  [0, "0 ns"],
  [0.0005, "500 ns"],
  [0.001, "1.00 µs"],
  [0.9999, "1.00 ms"],
  [1.5, "1.50 ms"],
  [25, "25.0 ms"],
  [250, "250 ms"],
  [999.9, "1.00 s"],
  [2500, "2.50 s"],
  [59_999, "1 min 0 s"],
  [90_000, "1 min 30 s"],
])("formats %d milliseconds as %s", (milliseconds, expected) => {
  expect(formatDuration(milliseconds)).toBe(expected);
});

test("shows the date only for another day", () => {
  const start = new Date(2026, 0, 2, 3, 4, 5, 6);
  const unixNano = `${start.getTime()}000000`;

  expect(formatRecentTime(unixNano, new Date(2026, 0, 2))).toBe("03:04:05.006");
  expect(formatRecentTime(unixNano, new Date(2026, 0, 3))).toBe("Jan 2, 03:04:05.006");
});
