import { expect, test } from "vitest";
import { differs } from "./draft-filters.ts";

test("compares only the named filters with the shown ones", () => {
  const filters = { query: "a", errors: true };

  expect(differs(["query"], filters, { query: "b", errors: true })).toBe(true);
  expect(differs(["errors"], filters, { query: "b", errors: true })).toBe(false);
  expect(differs(["errors", "query"], filters, { query: "b", errors: true })).toBe(true);
});

test("finds no difference while nothing is shown yet", () => {
  expect(differs(["query"], { query: "a" }, undefined)).toBe(false);
});
