import { expect, test } from "vitest";
import { isFiltering, parseTraceFilters } from "./trace-filters.ts";

test("reads filters from the address", () => {
  expect(parseTraceFilters({ query: 404, errors: true, longerThan: 500 })).toEqual({
    query: "404",
    errors: true,
    longerThan: 500,
  });
});

test("ignores filters that make no sense", () => {
  expect(parseTraceFilters({ errors: "maybe", longerThan: -1 })).toEqual({});
  expect(parseTraceFilters({ longerThan: "long", sort: "name" })).toEqual({});
});

test("knows when no filter is left", () => {
  expect(isFiltering({ query: undefined, sort: "duration" })).toBe(false);
  expect(isFiltering({ longerThan: 0 })).toBe(true);
});
