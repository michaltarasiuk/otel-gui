import { expect, test } from "vitest";
import { testSpan } from "../test/spans.ts";
import type { Span } from "./queries.ts";
import { buildSpanTree } from "./span-tree.ts";

const root = testSpan("root", null, 0, 100);

function rowsUnderRoot(spans: Span[]) {
  const { roots } = buildSpanTree([root, ...spans]);
  return roots[0]?.children?.map(({ label, children }) =>
    children ? `${label} ×${children.length}` : label,
  );
}

test("puts three or more identical calls in one row", () => {
  const { groups, nodes } = buildSpanTree([
    root,
    testSpan("a", "root", 10, 20, { name: "query" }),
    testSpan("b", "root", 30, 40, { name: "query" }),
    testSpan("c", "root", 50, 60, { name: "query" }),
  ]);
  const [group] = groups.values();

  expect(group).toMatchObject({ label: "query", start: 10, end: 60, selfTime: 30 });
  expect(group?.children?.map(({ value }) => value)).toEqual(["a", "b", "c"]);
  expect(nodes.get("a")?.parent).toBe(group);
  expect(nodes.get("root")?.selfTime).toBe(70);
});

test("groups calls that take turns", () => {
  const spans = [0, 1, 2].flatMap((turn) => [
    testSpan(`user ${turn}`, "root", turn * 10, turn * 10 + 5, { name: "user" }),
    testSpan(`post ${turn}`, "root", turn * 10 + 5, turn * 10 + 10, { name: "post" }),
  ]);

  expect(rowsUnderRoot(spans)).toEqual(["user ×3", "post ×3"]);
});

test("keeps other calls in rows of their own", () => {
  const query = { name: "query" };
  const twice = [testSpan("a", "root", 0, 1, query), testSpan("b", "root", 1, 2, query)];

  expect(rowsUnderRoot(twice)).toEqual(["query", "query"]);
  expect(
    rowsUnderRoot([...twice, testSpan("failed", "root", 2, 3, { ...query, statusCode: 2 })]),
  ).toEqual(["query", "query", "query"]);
  expect(
    rowsUnderRoot([...twice, testSpan("c", "root", 2, 3, { ...query, service: "other" })]),
  ).toEqual(["query", "query", "query"]);
});
