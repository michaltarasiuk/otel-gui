import { expect, test } from "vitest";
import { fileName, readDocuments } from "./trace-export.ts";

function request(traceId: string) {
  return JSON.stringify({ resourceSpans: [{ scopeSpans: [{ spans: [{ traceId }] }] }] });
}

test("reads one request or one request in every line", () => {
  expect(readDocuments(request("a"))).toMatchObject([{ traceIds: ["a"], hasLogs: false }]);
  expect(readDocuments(`${request("a")}\n${request("b")}\n`)).toMatchObject([
    { traceIds: ["a"] },
    { traceIds: ["b"] },
  ]);
});

test("finds nothing in other files", () => {
  expect(readDocuments("hello")).toEqual([]);
  expect(readDocuments("null")).toEqual([]);
  expect(readDocuments('{"name":"package"}')).toMatchObject([{ traceIds: [], hasLogs: false }]);
});

test("names a file after the trace", () => {
  expect(fileName("GET /products/:id", "0123456789abcdef")).toBe("get-products-id-01234567");
});
