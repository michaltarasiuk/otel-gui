import { expect, test } from "vitest";
import { testSpan } from "../test/spans.ts";
import { buildSpanTree } from "./span-tree.ts";
import type { SpanNode } from "./span-tree.ts";

function outline(nodes: SpanNode[] = []): unknown[] {
  return nodes.map(({ value, children }) => (children ? [value, outline(children)] : value));
}

test("nests spans under their parents, in start order", () => {
  const { roots, duration } = buildSpanTree([
    testSpan("second", "parent", 5, 6),
    testSpan("grandchild", "first", 2, 3),
    testSpan("parent", null, 0, 10),
    testSpan("first", "parent", 1, 4),
  ]);

  expect(outline(roots)).toEqual([["parent", [["first", ["grandchild"]], "second"]]]);
  expect(duration).toBe(10);
});

test("keeps nanosecond precision", () => {
  const { nodes } = buildSpanTree([
    testSpan("parent", null, 0, 1, { startTimeUnixNano: "1000000000000000001" }),
    testSpan("child", "parent", 0, 1, {
      startTimeUnixNano: "1000000000000000003",
      endTimeUnixNano: "1000000000000000008",
    }),
  ]);

  expect(nodes.get("child")).toMatchObject({ start: 0.000002, duration: 0.000005 });
});

test("shows a span whose parent never arrived at the top level", () => {
  const { roots } = buildSpanTree([
    testSpan("parent", null, 0, 10),
    testSpan("orphan", "missing", 1, 5),
    testSpan("child", "orphan", 2, 3),
  ]);

  expect(outline(roots)).toEqual(["parent", ["orphan", ["child"]]]);
  expect(roots.map((root) => root.hasMissingParent)).toEqual([false, true]);
});

test("shows every span when parents form a loop", () => {
  const { roots } = buildSpanTree([
    testSpan("a", "b", 0, 10),
    testSpan("b", "a", 1, 5),
    testSpan("self", "self", 2, 3),
  ]);

  expect(outline(roots)).toEqual([["a", ["b"]], "self"]);
});

test("treats a span that ends before it starts as instant", () => {
  const { nodes } = buildSpanTree([testSpan("span", null, 5, 1)]);

  expect(nodes.get("span")?.duration).toBe(0);
});

test("places events on the time axis, apart from exceptions", () => {
  const { nodes } = buildSpanTree([
    testSpan("parent", null, 0, 10),
    testSpan("child", "parent", 2, 8, {
      events: [
        { name: "retry", timeUnixNano: "1000000000005000000" },
        { name: "exception", timeUnixNano: "1000000000006000000" },
      ],
    }),
  ]);

  expect(nodes.get("child")?.events).toEqual([{ name: "retry", time: 5 }]);
});
