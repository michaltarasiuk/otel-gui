import { expect, test } from "vitest";
import { levelOf, minSeverity, parseLogFilters } from "./log-filters.ts";

test("reads filters from the address and ignores nonsense", () => {
  expect(parseLogFilters({ query: 500, level: "error", service: "web", last: "1h" })).toEqual({
    query: "500",
    level: "error",
    service: "web",
    last: "1h",
  });
  expect(parseLogFilters({ level: "loud", from: "yesterday" })).toEqual({});
});

test("names the level of a severity", () => {
  expect([0, 4, 9, 12, 13, 17, 24].map((severity) => levelOf(severity).name)).toEqual([
    "unknown",
    "debug",
    "info",
    "info",
    "warning",
    "error",
    "error",
  ]);
  expect(minSeverity("warning")).toBe(13);
  expect(minSeverity(undefined)).toBe(0);
});
