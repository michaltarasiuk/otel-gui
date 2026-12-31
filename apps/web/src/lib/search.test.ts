import { expect, test } from "vitest";
import { testSpan } from "../test/spans.ts";
import {
  findSpans,
  pruneRows,
  quickFilters,
  rowsAbove,
  rowsInOrder,
  searchTexts,
} from "./search.ts";
import { buildSpanTree } from "./span-tree.ts";
import type { SpanNode } from "./span-tree.ts";

const TREE = buildSpanTree([
  testSpan("root", null, 0, 100, { name: "GET /orders", service: "web" }),
  testSpan("query", "root", 0, 10, {
    name: "SELECT orders",
    service: "checkout",
    attributes: [{ key: "db.system.name", value: { stringValue: "postgresql" } }],
  }),
  testSpan("failed", "root", 10, 90, { service: "payments", statusCode: 2 }),
]);

function ids(nodes: Iterable<SpanNode>) {
  return [...nodes].map(({ value }) => value);
}

function find(query: string) {
  return ids(findSpans(searchTexts(TREE), query));
}

test("finds spans by name, service, ID and attributes", () => {
  expect(find("ORDERS")).toEqual(["root", "query"]);
  expect(find("orders web")).toEqual(["root"]);
  expect(find("failed")).toEqual(["failed"]);
  expect(find("db.system.name=postgresql")).toEqual(["query"]);
  expect(find("missing")).toEqual([]);
});

test("filters by critical path, errors and the longest self time", () => {
  const { critical, errors, slowest } = quickFilters(TREE);

  expect(ids(critical)).toEqual(["root", "query", "failed"]);
  expect(ids(errors)).toEqual(["failed"]);
  expect(ids(slowest)).toEqual(["failed"]);
});

test("keeps found spans and the rows above them", () => {
  const found = findSpans(searchTexts(TREE), "postgresql");
  const rows = pruneRows(TREE.roots, found.union(rowsAbove(found)));

  expect(ids(rowsInOrder(TREE.roots))).toEqual(["root", "query", "failed"]);
  expect(ids(rowsInOrder(rows))).toEqual(["root", "query"]);
});
