import { expect, test } from "vitest";
import { testSpan } from "../test/spans.ts";
import { criticalPath, criticalShares, selfTime, subtreeSections } from "./critical-path.ts";
import type { Span } from "./queries.ts";
import { buildSpanTree } from "./span-tree.ts";

function pathOf(spans: Span[]) {
  const sections = criticalPath(buildSpanTree(spans).roots);
  return Object.fromEntries(
    [...sections].map(([id, parts]) => [id, parts.map(({ start, end }) => [start, end])]),
  );
}

function selfTimeOf(spanId: string, spans: Span[]) {
  const node = buildSpanTree(spans).nodes.get(spanId);
  return node && selfTime(node);
}

test("follows children that run one after another", () => {
  const spans = [
    testSpan("parent", null, 0, 100),
    testSpan("first", "parent", 10, 40),
    testSpan("second", "parent", 40, 90),
  ];

  expect(pathOf(spans)).toEqual({
    parent: [
      [0, 10],
      [90, 100],
    ],
    first: [[10, 40]],
    second: [[40, 90]],
  });
});

test("skips a parallel child that finished earlier", () => {
  const spans = [
    testSpan("parent", null, 0, 100),
    testSpan("slow", "parent", 0, 100),
    testSpan("fast", "parent", 0, 50),
  ];

  expect(pathOf(spans)).toEqual({ slow: [[0, 100]] });
});

test("cuts a child that runs past its parent, and its children too", () => {
  const spans = [
    testSpan("parent", null, 0, 100),
    testSpan("child", "parent", 50, 150),
    testSpan("grandchild", "child", 80, 140),
    testSpan("late", "parent", 110, 120),
  ];

  expect(pathOf(spans)).toEqual({
    parent: [[0, 50]],
    child: [[50, 80]],
    grandchild: [[80, 100]],
  });
});

test("doesn't wait for a consumer started by a producer", () => {
  const spans = [
    testSpan("producer", null, 0, 100, { kind: 4 }),
    testSpan("consumer", "producer", 50, 90, { kind: 5 }),
  ];

  expect(pathOf(spans)).toEqual({ producer: [[0, 100]] });
  expect(selfTimeOf("producer", spans)).toBe(100);
});

test("joins the sections hidden inside a collapsed span", () => {
  const { roots, nodes } = buildSpanTree([
    testSpan("root", null, 0, 100),
    testSpan("parent", "root", 10, 90),
    testSpan("child", "parent", 20, 80),
  ]);
  const parent = nodes.get("parent");

  expect(parent && subtreeSections(criticalPath(roots), parent)).toEqual([{ start: 10, end: 90 }]);
});

test("bridges gaps that are too small to see", () => {
  const { criticalPath: sections, groups } = buildSpanTree([
    testSpan("parent", null, 0, 100),
    testSpan("a", "parent", 0, 30, { name: "query" }),
    testSpan("b", "parent", 31, 60, { name: "query" }),
    testSpan("c", "parent", 80, 100, { name: "query" }),
  ]);
  const [group] = groups.values();

  expect(group && subtreeSections(sections, group, 2)).toEqual([
    { start: 0, end: 60 },
    { start: 80, end: 100 },
  ]);
});

test("splits the critical path between services", () => {
  const tree = buildSpanTree([
    testSpan("parent", null, 0, 100, { service: "a" }),
    testSpan("child", "parent", 25, 100, { service: "b" }),
  ]);

  expect(criticalShares(tree)).toEqual([
    { service: "b", share: 0.75 },
    { service: "a", share: 0.25 },
  ]);
});

test("counts overlapping children once in self time", () => {
  const spans = [
    testSpan("parent", null, 0, 100),
    testSpan("first", "parent", 10, 50),
    testSpan("second", "parent", 30, 70),
    testSpan("late", "parent", 90, 120),
  ];

  expect(selfTimeOf("parent", spans)).toBe(30);
  expect(selfTimeOf("first", spans)).toBe(40);
});
