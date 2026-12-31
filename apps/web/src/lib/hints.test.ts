import { expect, test } from "vitest";
import { testSpan } from "../test/spans.ts";
import { findHints } from "./hints.ts";
import { buildSpanTree } from "./span-tree.ts";

function titles(...spans: Parameters<typeof buildSpanTree>[0]) {
  return findHints(buildSpanTree(spans)).map(({ title, target }) => [title, target]);
}

test("points at the span that failed first", () => {
  expect(
    titles(
      testSpan("root", null, 0, 10, { statusCode: 2 }),
      testSpan("call", "root", 0, 10, { statusCode: 2 }),
    ),
  ).toEqual([["call failed first", "call"]]);
});

test("doesn't blame a failed span for a parent that succeeded", () => {
  expect(
    findHints(
      buildSpanTree([
        testSpan("root", null, 0, 10),
        testSpan("call", "root", 0, 10, { statusCode: 2 }),
      ]),
    ),
  ).toMatchObject([{ title: "call failed", detail: "In service: error." }]);
});

test("finds repeated calls", () => {
  expect(
    titles(
      testSpan("root", null, 0, 30),
      ...[0, 10, 20].map((start) =>
        testSpan(`${start}`, "root", start, start + 10, { name: "SELECT" }),
      ),
    ),
  ).toEqual([["SELECT ran 3 times", "repeats-0"]]);
});

test("finds calls that waited for each other", () => {
  expect(
    titles(
      testSpan("root", null, 0, 100),
      testSpan("prices", "root", 0, 40),
      testSpan("stock", "root", 40, 100),
      testSpan("overlapping", "root", 90, 100),
    ),
  ).toEqual([["prices, stock ran one after another", "prices"]]);
});

test("finds time that no span covers", () => {
  expect(titles(testSpan("root", null, 0, 100), testSpan("query", "root", 0, 60))).toEqual([
    ["40.0 ms in root that no span covers", "root"],
  ]);
  expect(titles(testSpan("root", null, 0, 100))).toEqual([]);
});

test("points at a span without its parent", () => {
  expect(titles(testSpan("orphan", "lost", 0, 10))).toEqual([
    ["The span above orphan is missing", "orphan"],
  ]);
});

test("leads to the traces that should be one with this one", () => {
  const request = { traceId: "other", spanId: "request", service: "catalog", name: "GET /prices" };
  const tree = buildSpanTree([testSpan("root", null, 0, 10)]);

  expect(
    findHints(tree, { called: [{ ...request, callId: "root" }], caller: request }),
  ).toMatchObject([
    { title: "catalog made this request in another trace", target: "request", traceId: "other" },
    { title: "GET /prices in catalog has a trace of its own", traceId: "other" },
  ]);
});
