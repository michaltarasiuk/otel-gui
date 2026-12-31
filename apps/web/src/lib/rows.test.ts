import { expect, test } from "vitest";
import { testSpan } from "../test/spans.ts";
import { ancestorsOf, findRow, isOpen, reveal } from "./rows.ts";
import { buildSpanTree } from "./span-tree.ts";

test("reveals a span inside a closed parent and a closed group", () => {
  const tree = buildSpanTree([
    testSpan("root", null, 0, 100),
    testSpan("parent", "root", 0, 100),
    ...["a", "b", "c"].map((id) => testSpan(id, "parent", 10, 20, { name: "query" })),
  ]);
  const span = findRow(tree, "c");
  const ancestors = ancestorsOf(span);
  const closed = new Set(["parent"]);

  expect(ancestors.map(({ label }) => label)).toEqual(["query", "parent", "root"]);
  expect(ancestors.map((node) => isOpen(node, closed))).toEqual([false, false, true]);

  const revealed = reveal(span, closed);
  expect(ancestors.every((node) => isOpen(node, revealed))).toBe(true);
  expect(reveal(span, revealed)).toBe(revealed);
});
