import { ROOT_CONTEXT, SpanStatusCode, trace } from "@opentelemetry/api";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { beforeEach, expect, it } from "vitest";
import { openDatabase } from "./db.ts";
import { createSdk, exportSpans } from "./test/otel.ts";
import { startServer } from "./test/server.ts";

let origin: string;
let client: Client;

beforeEach(async () => {
  const db = openDatabase(":memory:");
  const server = await startServer(db);
  origin = server.origin;
  client = new Client({ name: "test", version: "1" });
  await client.connect(new StreamableHTTPClientTransport(new URL(`${origin}/mcp`)));
  return async () => {
    await client.close();
    server.close();
    db.close();
  };
});

async function call(name: string, input: Record<string, unknown> = {}) {
  const result = await client.callTool({ name, arguments: input });
  return (result.content as { text: string }[])[0]!.text;
}

async function sendTrace() {
  const { tracer, finishedSpans } = createSdk("web");
  const root = tracer.startSpan("GET /cart", { startTime: [1000, 0] });
  const inRoot = trace.setSpan(ROOT_CONTEXT, root);
  for (const second of [1, 2, 3]) {
    tracer.startSpan("SELECT", { startTime: [1000 + second, 0] }, inRoot).end([1001 + second, 0]);
  }
  const failed = tracer.startSpan(
    "login",
    { startTime: [1005, 0], attributes: { "user.password": "hunter2", "user.id": 7 } },
    inRoot,
  );
  failed.setStatus({ code: SpanStatusCode.ERROR, message: "No account for ann@example.com" });
  failed.end([1006, 0]);
  root.end([1010, 0]);
  await exportSpans("json", `${origin}/v1/traces`, await finishedSpans());
  return { root: root.spanContext(), failed: failed.spanContext() };
}

it("shows a trace as a tree without secrets", async () => {
  const { root, failed } = await sendTrace();

  const outline = await call("get_trace", { trace_id: root.traceId });

  expect(outline.split("\n").map((line) => line.replace(/ \| span \w+/, ""))).toEqual([
    "GET /cart | web | at 0 ms | took 10000 ms",
    "  SELECT | web | at 1000 ms | ran 3 times, 3000 ms in total",
    "  login | web | at 5000 ms | took 1000 ms | FAILED No account for [hidden]",
  ]);
  expect(
    JSON.parse(await call("get_span", { trace_id: root.traceId, span_id: failed.spanId })),
  ).toMatchObject({
    name: "login",
    durationMs: 1000,
    attributes: { "user.password": "[hidden]", "user.id": "7" },
  });
});

it("finds traces and errors", async () => {
  const { root } = await sendTrace();

  expect(JSON.parse(await call("list_traces", { only_errors: true, query: "cart" }))).toMatchObject(
    [{ traceId: root.traceId, name: "GET /cart", durationMs: 10_000, errorCount: 1 }],
  );
  expect(JSON.parse(await call("list_errors"))).toMatchObject([
    { operation: "login", message: "No account for [hidden]", newest: [{ traceId: root.traceId }] },
  ]);
  expect(JSON.parse(await call("list_traces", { last_minutes: 5 }))).toEqual([]);
});

it("answers every tool that only reads", async () => {
  await sendTrace();
  const { tools } = await client.listTools();

  expect(tools.every(({ annotations }) => annotations?.readOnlyHint)).toBe(true);
  for (const name of ["search_logs", "list_services", "list_database_queries", "list_metrics"]) {
    expect(JSON.parse(await call(name))).toBeInstanceOf(Array);
  }
  expect(await call("read_metric", { name: "none" })).toBe("Metric not found");
});
