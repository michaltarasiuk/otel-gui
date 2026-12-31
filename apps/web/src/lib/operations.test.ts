import { expect, test } from "vitest";
import { testSpan } from "../test/spans.ts";
import { summarizeOperations } from "./operations.ts";
import { buildSpanTree } from "./span-tree.ts";

test("adds up the calls of each operation", () => {
  const { nodes } = buildSpanTree([
    testSpan("root", null, 0, 100, { name: "GET /" }),
    testSpan("fast", "root", 0, 10, { name: "SELECT" }),
    testSpan("slow", "root", 10, 40, { name: "SELECT", statusCode: 2 }),
    testSpan("elsewhere", "root", 40, 50, { name: "SELECT", service: "other" }),
  ]);

  const operations = summarizeOperations([...nodes.values()]);

  expect(operations).toMatchObject([
    { name: "GET /", calls: 1, total: 100, self: 50, errors: 0 },
    { name: "SELECT", calls: 2, total: 40, self: 40, average: 20, errors: 1 },
    { name: "SELECT", service: "other", calls: 1, total: 10 },
  ]);
  expect(operations[1]?.slowest.value).toBe("slow");
});
