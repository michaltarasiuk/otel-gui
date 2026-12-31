import { ROOT_CONTEXT, SpanKind, SpanStatusCode, trace } from "@opentelemetry/api";
import type { Context } from "@opentelemetry/api";
import { hc } from "hono/client";
import { beforeEach, expect, it } from "vitest";
import type { AppType } from "./app.ts";
import { DEFAULT_PROJECT_ID } from "./constants.ts";
import { openDatabase } from "./db.ts";
import { newErrors } from "./new-errors.ts";
import { createSdk, exportSpans } from "./test/otel.ts";
import { startServer } from "./test/server.ts";

let db: ReturnType<typeof openDatabase>;
let url: string;
let api: ReturnType<typeof hc<AppType>>["api"];
let sdk: ReturnType<typeof createSdk>;

beforeEach(async () => {
  db = openDatabase(":memory:");
  const { origin, close } = await startServer(db);
  url = `${origin}/v1/traces`;
  api = hc<AppType>(origin).api;
  sdk = createSdk();
  return () => {
    close();
    db.close();
  };
});

function fail(
  name: string,
  second: number,
  message: string,
  seconds = 1,
  parent: Context = ROOT_CONTEXT,
) {
  const span = sdk.tracer.startSpan(name, { startTime: [second, 0] }, parent);
  span.recordException(new TypeError(message), [second, 0]);
  span.setStatus({ code: SpanStatusCode.ERROR });
  span.end([second + seconds, 0]);
}

async function send() {
  await exportSpans("json", url, await sdk.finishedSpans());
}

async function listErrors(query: { from?: string; to?: string } = {}) {
  const res = await api.errors.$get({ query });
  if (!res.ok) throw new Error(`API responded with ${res.status}`);
  return (await res.json()).found;
}

async function summarize(query: { service?: string; from?: string; to?: string } = {}) {
  const res = await api.calls.$get({ query });
  if (!res.ok) throw new Error(`API responded with ${res.status}`);
  return (await res.json()).summary;
}

function listNew(since: number, now: number) {
  return newErrors(db, DEFAULT_PROJECT_ID, since * 1000, now * 1000).map(({ message }) => message);
}

async function separatedOf({ traceId }: { traceId: string }) {
  return (await api.traces[":traceId"].separated.$get({ param: { traceId } })).json();
}

it("puts the same error in one row", async () => {
  fail("load", 1000, "Order 1 not found");
  fail("load", 1090, "Order 2 not found");
  fail("load", 1090, "Out of memory");
  await send();

  const found = await listErrors();

  expect(found?.errors).toMatchObject([
    { type: "TypeError", message: "Out of memory", count: 1 },
    {
      type: "TypeError",
      message: "Order 2 not found",
      operation: "load",
      count: 2,
      traceCount: 2,
      firstSeen: "1000000000000",
      lastSeen: "1090000000000",
      occurrences: [{ message: "Order 2 not found" }, { message: "Order 1 not found" }],
    },
  ]);
  expect(found?.errors[1]?.counts.filter((count) => count > 0)).toEqual([1, 1]);
});

it("counts an error where it started, not in every span it went through", async () => {
  const parent = sdk.tracer.startSpan("request", { startTime: [1000, 0] });
  fail("query", 1000, "Connection refused", 1, trace.setSpan(ROOT_CONTEXT, parent));
  parent.setStatus({ code: SpanStatusCode.ERROR, message: "Internal error" });
  parent.end([1002, 0]);
  await send();

  expect((await listErrors())?.errors).toMatchObject([{ operation: "query", count: 1 }]);
});

it("lists errors of the requested time only", async () => {
  fail("early", 1000, "Early");
  fail("late", 2000, "Late");
  await send();

  const found = await listErrors({ from: "1500000", to: "2500000" });

  expect(found?.errors.map(({ message }) => message)).toEqual(["Late"]);
  expect(await listErrors({ from: "3000000" })).toBeNull();
});

it("summarizes the calls a service received", async () => {
  for (const [name, seconds] of [
    ["GET /", 1],
    ["GET /", 3],
    ["GET /slow", 9],
  ] as const) {
    const request = sdk.tracer.startSpan(name, { kind: SpanKind.SERVER, startTime: [1000, 0] });
    const context = trace.setSpan(ROOT_CONTEXT, request);
    sdk.tracer.startSpan("query", { startTime: [1000, 0] }, context).end([1001, 0]);
    if (seconds === 9) request.setStatus({ code: SpanStatusCode.ERROR });
    request.end([1000 + seconds, 0]);
  }
  await send();

  const summary = await summarize();
  const [service] = summary?.rows ?? [];

  expect(summary?.rows).toHaveLength(1);
  expect(service).toMatchObject({ calls: 3, failed: 1, median: 3000 });
  expect(service?.callCounts.filter((count) => count > 0)).toEqual([3]);
  expect(service?.failedCounts.filter((count) => count > 0)).toEqual([1]);

  const operations = await summarize({ service: service?.name });
  expect(operations?.rows).toMatchObject([
    { name: "GET /", calls: 2, failed: 0, median: 2000 },
    { name: "GET /slow", calls: 1, failed: 1, p95: 9000 },
  ]);
  expect(await summarize({ service: "unknown" })).toBeNull();
});

it("maps which service calls which, and their databases", async () => {
  const shop = createSdk("shop");
  const stock = createSdk("stock");
  const request = shop.tracer.startSpan("GET /", { kind: SpanKind.SERVER, startTime: [1000, 0] });
  const inRequest = trace.setSpan(ROOT_CONTEXT, request);
  const call = shop.tracer.startSpan(
    "GET",
    { kind: SpanKind.CLIENT, startTime: [1000, 0] },
    inRequest,
  );
  const received = stock.tracer.startSpan(
    "GET /stock",
    { kind: SpanKind.SERVER, startTime: [1000, 0] },
    trace.setSpan(ROOT_CONTEXT, call),
  );
  const query = stock.tracer.startSpan(
    "SELECT stock",
    {
      kind: SpanKind.CLIENT,
      startTime: [1000, 0],
      attributes: { "db.system.name": "postgresql" },
    },
    trace.setSpan(ROOT_CONTEXT, received),
  );
  query.end([1000, 500_000_000]);
  received.setStatus({ code: SpanStatusCode.ERROR });
  received.end([1001, 0]);
  call.end([1001, 0]);
  request.end([1002, 0]);
  await exportSpans("json", url, await shop.finishedSpans());
  await exportSpans("json", url, await stock.finishedSpans());

  const map = await (await api["service-map"].$get({ query: {} })).json();

  expect(map).toEqual({
    services: [
      { name: "shop", calls: 1, failed: 0, p95: 2000 },
      { name: "stock", calls: 1, failed: 1, p95: 1000 },
    ],
    calls: [{ source: "shop", target: "stock", calls: 1, failed: 1, p95: 1000 }],
    databaseCalls: [{ source: "stock", target: "postgresql", calls: 1, failed: 0, p95: 500 }],
  });
});

it("puts the same database query in one row", async () => {
  const runQuery = (second: number, text: string, parent: Context) =>
    sdk.tracer
      .startSpan(
        "SELECT users",
        {
          kind: SpanKind.CLIENT,
          startTime: [1000, 0],
          attributes: { "db.system.name": "postgresql", "db.query.text": text },
        },
        parent,
      )
      .end([1000 + second, 0]);
  const root = sdk.tracer.startSpan("GET /", { startTime: [1000, 0] });
  const inRoot = trace.setSpan(ROOT_CONTEXT, root);
  runQuery(1, "SELECT * FROM users WHERE id = 1", inRoot);
  runQuery(3, "SELECT * FROM users WHERE id = 2", inRoot);
  runQuery(2, "SELECT * FROM users WHERE id = 3", ROOT_CONTEXT);
  runQuery(4, "SELECT count(*) FROM users", ROOT_CONTEXT);
  root.end([1010, 0]);
  await send();

  const res = await api.queries.$get({ query: {} });
  if (!res.ok) throw new Error(`API responded with ${res.status}`);
  const { found } = await res.json();

  expect(found?.queries.toSorted((a, b) => b.count - a.count)).toMatchObject([
    {
      text: "SELECT * FROM users WHERE id = ?",
      system: "postgresql",
      count: 3,
      failed: 0,
      traceCount: 2,
      total: 6000,
      median: 2000,
      p95: 3000,
      mostRepeated: { traceId: root.spanContext().traceId, count: 2 },
      slowest: [{ duration: 3000 }, { duration: 2000 }, { duration: 1000 }],
    },
    { text: "SELECT count(*) FROM users", count: 1 },
  ]);
});

it("compares the versions of a service", async () => {
  const other = createSdk("other", "9");
  other.tracer.startSpan("GET /", { startTime: [900, 0] }).end([999, 0]);
  await exportSpans("json", url, await other.finishedSpans());
  for (const [version, second, seconds] of [
    ["2", 2000, 3],
    ["1", 1000, 1],
    ["1", 1100, 2],
  ] as const) {
    const { tracer, finishedSpans } = createSdk("shop", version);
    tracer.startSpan("GET /", { startTime: [second, 0] }).end([second + seconds, 0]);
    await exportSpans("json", url, await finishedSpans());
  }

  const res = await api.versions.$get({ query: { service: "shop" } });
  if (!res.ok) throw new Error(`API responded with ${res.status}`);

  expect((await res.json()).versions).toEqual([
    {
      version: "1",
      firstCall: "1000000000000",
      operations: [{ name: "GET /", calls: 2, failed: 0, median: 1500, p95: 1950 }],
    },
    {
      version: "2",
      firstCall: "2000000000000",
      operations: [{ name: "GET /", calls: 1, failed: 0, median: 3000, p95: 3000 }],
    },
  ]);
});

it("reports an error that never happened before once it had time to arrive", async () => {
  fail("load", 1000, "Order 1 not found");
  await send();
  expect(listNew(2000, 2000)).toEqual([]);

  fail("load", 2010, "Order 2 not found");
  fail("load", 2011, "Out of memory");
  await send();

  expect(listNew(2000, 2012)).toEqual([]);
  expect(listNew(2000, 2020)).toEqual(["Out of memory"]);
  expect(listNew(2015, 2020)).toEqual([]);
});

it("waits for the cause of a long call that failed", async () => {
  fail("load", 2000, "Out of memory", 20);
  await send();

  expect(listNew(2000, 2024)).toEqual([]);
  expect(listNew(2000, 2026)).toEqual(["Out of memory"]);
});

it("reports a call that started before the page opened and failed later", async () => {
  fail("load", 1990, "Timed out", 20);
  await send();

  expect(listNew(2000, 2020)).toEqual(["Timed out"]);
});

it("does not call an error new when it happened days ago", async () => {
  const twoDays = 2 * 24 * 60 * 60;
  fail("load", 1000, "Out of memory");
  fail("load", 1000 + twoDays, "Out of memory");
  await send();

  expect(listNew(900 + twoDays, 1100 + twoDays)).toEqual([]);
});

it("finds the trace of a service that didn't continue the caller's trace", async () => {
  const request = { "http.request.method": "GET" };
  const web = createSdk("web");
  const call = web.tracer.startSpan("GET", {
    kind: SpanKind.CLIENT,
    startTime: [1000, 0],
    attributes: { ...request, "url.full": "http://localhost:3001/prices?id=1" },
  });
  call.end([1005, 0]);
  const catalog = createSdk("catalog");
  const [prices] = ["/prices", "/health"].map((path) => {
    const span = catalog.tracer.startSpan(`GET ${path}`, {
      kind: SpanKind.SERVER,
      startTime: [1001, 0],
      attributes: { ...request, "url.path": path },
    });
    span.end([1004, 0]);
    return span.spanContext();
  });
  await exportSpans("json", url, await web.finishedSpans());
  await exportSpans("json", url, await catalog.finishedSpans());

  expect(await separatedOf(call.spanContext())).toMatchObject({
    called: [{ traceId: prices?.traceId, service: "catalog", callId: call.spanContext().spanId }],
    caller: null,
  });
  expect(await separatedOf(prices!)).toMatchObject({
    called: [],
    caller: { traceId: call.spanContext().traceId, service: "web" },
  });
});

it("gives each of two equal calls its own separated trace", async () => {
  const attributes = { "http.request.method": "GET", "url.path": "/prices" };
  const web = createSdk("web");
  const parent = web.tracer.startSpan("page", { startTime: [1000, 0] });
  const inParent = trace.setSpan(ROOT_CONTEXT, parent);
  for (const kind of [SpanKind.CLIENT, SpanKind.CLIENT]) {
    web.tracer
      .startSpan("GET", { kind, startTime: [1000, 0], attributes }, inParent)
      .end([1005, 0]);
  }
  parent.end([1006, 0]);
  const catalog = createSdk("catalog");
  for (const second of [1001, 1002]) {
    catalog.tracer
      .startSpan("GET", { kind: SpanKind.SERVER, startTime: [second, 0], attributes })
      .end([1004, 0]);
  }
  await exportSpans("json", url, await web.finishedSpans());
  await exportSpans("json", url, await catalog.finishedSpans());

  const { called } = await separatedOf(parent.spanContext());
  expect(new Set(called.map(({ traceId }) => traceId)).size).toBe(2);
});
