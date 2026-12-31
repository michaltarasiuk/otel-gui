import { expect, test } from "vitest";
import { testSpan } from "../test/spans.ts";
import { flameBars } from "./flame.ts";
import { pruneRows } from "./search.ts";
import { buildSpanTree } from "./span-tree.ts";

test("puts children under their parent and overlapping calls below each other", () => {
  const { roots } = buildSpanTree([
    testSpan("root", null, 0, 100),
    testSpan("first", "root", 0, 50),
    testSpan("inside", "first", 10, 20),
    testSpan("parallel", "root", 5, 60),
    testSpan("after", "root", 60, 90),
  ]);

  const rows = Object.fromEntries(flameBars(roots).map(({ node, row }) => [node.value, row]));

  expect(rows).toEqual({ root: 0, first: 1, inside: 2, parallel: 3, after: 1 });
});

test("shows each repeated call on its own", () => {
  const { roots } = buildSpanTree([
    testSpan("root", null, 0, 100),
    ...[0, 20, 40].map((start) =>
      testSpan(`query-${start}`, "root", start, start + 10, { name: "SELECT" }),
    ),
  ]);

  expect(flameBars(roots).map(({ row }) => row)).toEqual([0, 1, 1, 1]);
});

test("keeps the depth of spans whose neighbours are hidden", () => {
  const { roots, nodes } = buildSpanTree([
    testSpan("root", null, 0, 100),
    testSpan("child", "root", 0, 50),
    testSpan("inside", "child", 10, 20),
    testSpan("hidden", "root", 60, 90),
  ]);
  const kept = ["root", "child", "inside"].map((value) => nodes.get(value)!);

  const bars = flameBars(pruneRows(roots, new Set(kept)));

  expect(bars.map(({ node, row }) => [node.value, row])).toEqual([
    ["root", 0],
    ["child", 1],
    ["inside", 2],
  ]);
});

test("lists the bars from left to right", () => {
  const { roots } = buildSpanTree([
    testSpan("root", null, 0, 100),
    testSpan("child", "root", 0, 50),
    testSpan("late", "child", 40, 50),
    testSpan("early", "root", 5, 6),
  ]);

  expect(flameBars(roots).map(({ node }) => node.value)).toEqual([
    "root",
    "child",
    "early",
    "late",
  ]);
});
