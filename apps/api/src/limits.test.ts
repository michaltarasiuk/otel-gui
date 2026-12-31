import { ROOT_CONTEXT, SpanKind, SpanStatusCode, trace } from "@opentelemetry/api";
import { hc } from "hono/client";
import { beforeEach, expect, it } from "vitest";
import type { AppType } from "./app.ts";
import { openDatabase } from "./db.ts";
import { createSdk, exportSpans } from "./test/otel.ts";
import { startServer } from "./test/server.ts";

let api: ReturnType<typeof hc<AppType>>["api"];
let slowTraceId: string;

beforeEach(async () => {
  const db = openDatabase(":memory:");
  const { origin, close } = await startServer(db);
  api = hc<AppType>(origin).api;

  const { tracer, finishedSpans } = createSdk("web");
  tracer.startSpan("GET /cart", { startTime: [1000, 0] }).end([1001, 0]);
  const slow = tracer.startSpan("GET /cart", { startTime: [1000, 0] });
  slowTraceId = slow.spanContext().traceId;
  const inSlow = trace.setSpan(ROOT_CONTEXT, slow);
  const load = tracer.startSpan("load", { startTime: [1000, 0] }, inSlow);
  for (const name of ["SELECT carts", "SELECT items"]) {
    const attributes = { "db.system.name": "postgresql" };
    const query = tracer.startSpan(
      name,
      { kind: SpanKind.CLIENT, startTime: [1000, 0], attributes },
      trace.setSpan(ROOT_CONTEXT, load),
    );
    query.setStatus({ code: SpanStatusCode.ERROR });
    query.end([1001, 0]);
  }
  load.end([1002, 0]);
  slow.end([1003, 0]);
  await exportSpans("json", `${origin}/v1/traces`, await finishedSpans());

  return () => {
    close();
    db.close();
  };
});

async function check(limit: Record<string, unknown>) {
  const res = await api.limits.check.$post({
    json: { limits: [{ operation: "GET /cart", ...limit }] },
  });
  if (!res.ok) throw new Error(`API responded with ${res.status}`);
  return (await res.json()).results[0];
}

it("accepts calls within their limits", async () => {
  expect(await check({ maxDuration: 3000, maxQueries: 2, maxErrors: 2 })).toEqual({
    operation: "GET /cart",
    calls: 2,
    isCut: false,
    broken: [],
  });
});

it("reports the worst call over each limit", async () => {
  expect(await check({ service: "web", maxDuration: 2000, maxQueries: 1, maxErrors: 0 })).toEqual({
    operation: "GET /cart",
    service: "web",
    calls: 2,
    isCut: false,
    broken: [
      { measure: "duration", max: 2000, value: 3000, traceId: slowTraceId },
      { measure: "queries", max: 1, value: 2, traceId: slowTraceId },
      { measure: "errors", max: 0, value: 2, traceId: slowTraceId },
    ],
  });
});

it("counts no calls of another service", async () => {
  expect(await check({ service: "other", maxDuration: 1 })).toMatchObject({ calls: 0, broken: [] });
});
