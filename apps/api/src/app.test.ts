import { ROOT_CONTEXT, SpanStatusCode, trace } from "@opentelemetry/api";
import { hc } from "hono/client";
import type { InferRequestType } from "hono/client";
import { beforeEach, describe, expect, it } from "vitest";
import type { AppType } from "./app.ts";
import { createApp } from "./app.ts";
import { deleteOldTraces, openDatabase } from "./db.ts";
import { DEFAULT_PROJECT_ID } from "./constants.ts";
import { createSdk, exportSpans } from "./test/otel.ts";
import { startServer } from "./test/server.ts";

type TracesQuery = InferRequestType<typeof api.traces.$get>["query"];

let db: ReturnType<typeof openDatabase>;
let url: string;
let api: ReturnType<typeof hc<AppType>>["api"];

beforeEach(async () => {
  db = openDatabase(":memory:");
  const { origin, close } = await startServer(db);
  url = `${origin}/v1/traces`;
  api = hc<AppType>(origin).api;
  return () => {
    close();
    db.close();
  };
});

async function listTraces(query: TracesQuery = {}) {
  const res = await api.traces.$get({ query });
  if (!res.ok) throw new Error(`API responded with ${res.status}`);
  const { traces } = await res.json();
  return traces;
}

async function listNames(query: TracesQuery) {
  const traces = await listTraces(query);
  return traces.map(({ name }) => name);
}

async function getHistogram(query: TracesQuery = {}) {
  const res = await api.traces.histogram.$get({ query });
  if (!res.ok) throw new Error(`API responded with ${res.status}`);
  return (await res.json()).histogram;
}

it("reports health", async () => {
  const res = await api.health.$get();
  expect(res.status).toBe(200);
  expect(await res.json()).toMatchObject({ status: "ok" });
});

it("summarizes a trace", async () => {
  const { tracer, finishedSpans } = createSdk();
  const parent = tracer.startSpan("parent", { startTime: [1, 0] });
  const context = trace.setSpan(ROOT_CONTEXT, parent);
  const child = tracer.startSpan("child", { startTime: [2, 0] }, context);
  child.setStatus({ code: SpanStatusCode.ERROR });
  child.end([3, 0]);
  parent.end([4, 1]);
  await exportSpans("protobuf", url, await finishedSpans());

  expect(await listTraces()).toEqual([
    {
      traceId: parent.spanContext().traceId,
      service: "my-service",
      name: "parent",
      startTimeUnixNano: "1000000000",
      durationNano: "3000000001",
      spanCount: 2,
      errorCount: 1,
    },
  ]);
});

it("accepts text with half of an emoji, which JavaScript sends after cutting it", async () => {
  const { tracer, finishedSpans } = createSdk();
  tracer.startSpan("whole").end();
  tracer.startSpan("cut").setAttribute("title", "Party 🎉".slice(0, -1)).end();
  await exportSpans("json", url, await finishedSpans());

  expect((await listNames({})).toSorted()).toEqual(["cut", "whole"]);
});

it("lists the newest trace first", async () => {
  const { tracer, finishedSpans } = createSdk();
  tracer.startSpan("older", { startTime: [1, 0] }).end([2, 0]);
  tracer.startSpan("newer", { startTime: [3, 0] }).end([4, 0]);
  await exportSpans("protobuf", url, await finishedSpans());

  const traces = await listTraces();

  expect(traces.map(({ name }) => name)).toEqual(["newer", "older"]);
});

it("lists only the newest 100 traces", async () => {
  const { tracer, finishedSpans } = createSdk();
  for (let second = 1; second <= 101; second++) {
    tracer.startSpan(`${second}`, { startTime: [second, 0] }).end([second, 1]);
  }
  await exportSpans("protobuf", url, await finishedSpans());

  const traces = await listTraces();

  expect(traces).toHaveLength(100);
  expect(traces.at(-1)?.name).toBe("2");
});

describe("filters", () => {
  it("finds a trace by words from any of its spans", async () => {
    const { tracer, finishedSpans } = createSdk();
    const parent = tracer.startSpan("GET /orders", { startTime: [2, 0] });
    tracer.startSpan("SELECT orders", {}, trace.setSpan(ROOT_CONTEXT, parent)).end();
    parent.end();
    tracer.startSpan("GET /health", { startTime: [1, 0] }).end();
    await exportSpans("protobuf", url, await finishedSpans());

    expect(await listNames({ query: "select get" })).toEqual(["GET /orders"]);
    expect(await listNames({ query: "MY-SERVICE" })).toEqual(["GET /orders", "GET /health"]);
    expect(await listNames({ query: parent.spanContext().traceId })).toEqual(["GET /orders"]);
    expect(await listNames({ query: "100%" })).toEqual([]);
  });

  it("finds a trace by attributes of its spans and services", async () => {
    const { tracer, finishedSpans } = createSdk();
    const attributes = { status: 500, cached: false, user: "Jan Nowak", ratio: 0.5 };
    tracer.startSpan("matching", { attributes }).end();
    tracer.startSpan("other", { attributes: { status: 5000, label: "status" } }).end();
    await exportSpans("protobuf", url, await finishedSpans());

    expect(await listNames({ query: "status=500" })).toEqual(["matching"]);
    expect(await listNames({ query: 'cached=false ratio=0.5 user="jan nowak"' })).toEqual([
      "matching",
    ]);
    expect(await listNames({ query: "service.name=my-service" })).toHaveLength(2);
    expect(await listNames({ query: "status=500 other" })).toEqual([]);
  });

  it("finds a trace by every kind of attribute value", async () => {
    const { tracer, finishedSpans } = createSdk();
    const attributes = {
      text: 'say "100%"',
      count: 42,
      cached: true,
      tiny: 0.000025,
      huge: 1e21,
      "key.with_mark": "a_b",
    };
    tracer.startSpan("match", { attributes }).end();
    tracer.startSpan("other", { attributes: { count: 421, "key.with_mark": "axb" } }).end();
    await exportSpans("protobuf", url, await finishedSpans());

    for (const query of [
      String.raw`text="SAY \"100%\""`,
      "count=42",
      "cached=true",
      "tiny=0.000025",
      "huge=1e+21",
      "key.with_mark=a_b",
    ]) {
      expect(await listNames({ query })).toEqual(["match"]);
    }
  });

  it("finds an attribute whose key also appears inside another one", async () => {
    const res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        resourceSpans: [
          {
            scopeSpans: [
              {
                spans: [
                  {
                    traceId: "1".repeat(32),
                    spanId: "1".repeat(16),
                    name: "nested",
                    startTimeUnixNano: "1",
                    endTimeUnixNano: "2",
                    attributes: [
                      {
                        key: "response",
                        value: {
                          kvlistValue: { values: [{ key: "status", value: { intValue: 1 } }] },
                        },
                      },
                      { key: "status", value: { intValue: 500 } },
                    ],
                  },
                ],
              },
            ],
          },
        ],
      }),
    });

    expect(res.status).toBe(200);
    expect(await listNames({ query: "status=500" })).toEqual(["nested"]);
    expect(await listNames({ query: "status=5" })).toEqual([]);
  });

  it("ignores case in every alphabet", async () => {
    const { tracer, finishedSpans } = createSdk();
    tracer.startSpan("Łódź").end();
    await exportSpans("protobuf", url, await finishedSpans());

    expect(await listNames({ query: "ŁÓDŹ" })).toEqual(["Łódź"]);
  });

  it("keeps the same traces for a time range as the histogram counts", async () => {
    const { tracer, finishedSpans } = createSdk();
    const start = 1_767_225_600_000;
    for (let i = 0; i < 80; i++) tracer.startSpan("GET /", { startTime: start + i }).end();
    await exportSpans("protobuf", url, await finishedSpans());

    for (let from = start; from < start + 80; from++) {
      const query = { from: String(from), to: String(from + 1) };
      expect(await listTraces(query)).toHaveLength(1);
    }
  });

  it("keeps only traces with errors", async () => {
    const { tracer, finishedSpans } = createSdk();
    tracer.startSpan("passed").end();
    tracer.startSpan("failed").setStatus({ code: SpanStatusCode.ERROR }).end();
    await exportSpans("protobuf", url, await finishedSpans());

    expect(await listNames({ errors: "true" })).toEqual(["failed"]);
  });

  it("keeps only traces longer than a number of milliseconds", async () => {
    const { tracer, finishedSpans } = createSdk();
    tracer.startSpan("exact", { startTime: [1, 0] }).end([1, 500_000_000]);
    tracer.startSpan("longer", { startTime: [1, 0] }).end([1, 500_000_001]);
    await exportSpans("protobuf", url, await finishedSpans());

    expect(await listNames({ longerThan: "500" })).toEqual(["longer"]);
  });

  it("sorts by duration, spans or errors", async () => {
    const { tracer, finishedSpans } = createSdk();
    tracer.startSpan("newest", { startTime: [9, 0] }).end([9, 1]);
    tracer.startSpan("longest", { startTime: [2, 0] }).end([8, 0]);
    const largest = tracer.startSpan("largest", { startTime: [1, 0] });
    const context = trace.setSpan(ROOT_CONTEXT, largest);
    tracer
      .startSpan("child", { startTime: [1, 0] }, context)
      .setStatus({ code: SpanStatusCode.ERROR })
      .end([1, 1]);
    largest.end([1, 2]);
    await exportSpans("protobuf", url, await finishedSpans());

    expect(await listNames({})).toEqual(["newest", "longest", "largest"]);
    expect(await listNames({ sort: "duration" })).toEqual(["longest", "largest", "newest"]);
    expect(await listNames({ sort: "spans" })).toEqual(["largest", "newest", "longest"]);
    expect(await listNames({ sort: "errors" })).toEqual(["largest", "newest", "longest"]);
  });

  it("keeps only traces started in a time range", async () => {
    const { tracer, finishedSpans } = createSdk();
    for (const second of [1, 2, 3]) {
      tracer.startSpan(`${second}`, { startTime: [second, 0] }).end([second, 1]);
    }
    await exportSpans("protobuf", url, await finishedSpans());

    expect(await listNames({ from: "2000", to: "3000" })).toEqual(["2"]);
  });

  it("searches past the newest 100 traces", async () => {
    const { tracer, finishedSpans } = createSdk();
    tracer.startSpan("oldest", { startTime: [1, 0] }).end([1, 1]);
    for (let second = 2; second <= 102; second++) {
      tracer.startSpan("newer", { startTime: [second, 0] }).end([second, 1]);
    }
    await exportSpans("protobuf", url, await finishedSpans());

    expect(await listNames({ query: "oldest" })).toEqual(["oldest"]);
  });

  it("refuses a length that isn't a number", async () => {
    const res = await api.traces.$get({ query: { longerThan: "long" } });
    expect(res.status).toBe(400);
  });
});

it("names a trace after its root, even when a child starts earlier", async () => {
  const { tracer, finishedSpans } = createSdk();
  const parent = tracer.startSpan("parent", { startTime: [2, 0] });
  const context = trace.setSpan(ROOT_CONTEXT, parent);
  tracer.startSpan("child", { startTime: [1, 0] }, context).end([3, 0]);
  parent.end([3, 0]);
  await exportSpans("protobuf", url, await finishedSpans());

  const traces = await listTraces();

  expect(traces).toMatchObject([{ name: "parent" }]);
});

it("names a trace after its earliest span while the root is missing", async () => {
  const { tracer, finishedSpans } = createSdk();
  const context = trace.setSpan(ROOT_CONTEXT, tracer.startSpan("parent"));
  tracer.startSpan("second", { startTime: [2, 0] }, context).end([3, 0]);
  tracer.startSpan("first", { startTime: [1, 0] }, context).end([3, 0]);
  await exportSpans("protobuf", url, await finishedSpans());

  const traces = await listTraces();

  expect(traces).toMatchObject([{ name: "first" }]);
});

it("returns the spans of one trace in start order", async () => {
  const { tracer, finishedSpans } = createSdk();
  const parent = tracer.startSpan("parent", { startTime: [1, 1], attributes: { count: 1 } });
  const context = trace.setSpan(ROOT_CONTEXT, parent);
  tracer.startSpan("child", { startTime: [2, 0] }, context).end([3, 0]);
  parent.end([4, 0]);
  tracer.startSpan("other").end();
  await exportSpans("protobuf", url, await finishedSpans());

  const { traceId, spanId } = parent.spanContext();
  const res = await api.traces[":traceId"].$get({ param: { traceId } });

  expect(await res.json()).toMatchObject({
    spans: [
      {
        name: "parent",
        parentSpanId: null,
        startTimeUnixNano: "1000000001",
        endTimeUnixNano: "4000000000",
        attributes: [{ key: "count", value: { intValue: "1" } }],
      },
      { name: "child", parentSpanId: spanId },
    ],
  });
});

it("returns 404 for an unknown trace", async () => {
  const res = await api.traces[":traceId"].$get({ param: { traceId: "unknown" } });
  expect(res.status).toBe(404);
});

it("hides spans that another project sent for the same trace", async () => {
  const { tracer, finishedSpans } = createSdk();
  const parent = tracer.startSpan("parent");
  tracer.startSpan("child", {}, trace.setSpan(ROOT_CONTEXT, parent)).end();
  parent.end();
  await exportSpans("protobuf", url, await finishedSpans());
  db.exec("UPDATE spans SET project_id = 'other' WHERE name = 'child'");

  const { traceId } = parent.spanContext();
  const detail = await api.traces[":traceId"].$get({ param: { traceId } });

  expect(await listTraces()).toMatchObject([{ name: "parent", spanCount: 1 }]);
  expect(await detail.json()).toMatchObject({ spans: [{ name: "parent" }] });
});

describe("histogram", () => {
  beforeEach(async () => {
    const { tracer, finishedSpans } = createSdk();
    tracer.startSpan("first", { startTime: [100, 0] }).end([101, 0]);
    tracer.startSpan("second", { startTime: [100, 900_000_000] }).end([101, 0]);
    const failed = tracer.startSpan("failed", { startTime: [170, 0] });
    failed.setStatus({ code: SpanStatusCode.ERROR }).end([171, 0]);
    await exportSpans("protobuf", url, await finishedSpans());
  });

  it("counts traces and failures over time", async () => {
    expect(await getHistogram()).toEqual({
      from: 100_000,
      to: 171_000,
      step: 1000,
      buckets: [
        { start: 100_000, traces: 2, failed: 0 },
        { start: 170_000, traces: 1, failed: 1 },
      ],
    });
  });

  it("covers the whole requested range", async () => {
    expect(await getHistogram({ from: "0", to: "3600000", errors: "true" })).toEqual({
      from: 0,
      to: 3_600_000,
      step: 60_000,
      buckets: [{ start: 120_000, traces: 1, failed: 1 }],
    });
  });

  it("keeps the same range when nothing matches", async () => {
    expect(await getHistogram({ query: "missing" })).toMatchObject({
      from: 100_000,
      to: 171_000,
      buckets: [],
    });
  });
});

it("finds what slow traces have in common", async () => {
  const { tracer, finishedSpans } = createSdk();
  for (let second = 1; second <= 4; second++) {
    const isSlow = second > 2;
    const attributes = { region: isSlow ? "eu" : "us", cached: false };
    tracer
      .startSpan("GET /", { startTime: [second, 0], attributes })
      .end([second, isSlow ? 900_000_000 : 1_000_000]);
  }
  await exportSpans("protobuf", url, await finishedSpans());

  const res = await api.traces.common.$get({
    query: { startedFrom: "0", startedTo: "10000", shortest: "500", longest: "1000" },
  });

  expect(await res.json()).toEqual({
    selected: 2,
    others: 2,
    attributes: [{ key: "region", value: "eu", selected: 1, others: 0 }],
  });
});

it("compares every trace it can select, down to no duration at all", async () => {
  const { tracer, finishedSpans } = createSdk();
  tracer.startSpan("instant", { startTime: [1, 0] }).end([1, 0]);
  tracer.startSpan("slow", { startTime: [2, 0] }).end([3, 0]);
  await exportSpans("protobuf", url, await finishedSpans());

  const res = await api.traces.common.$get({
    query: { startedFrom: "1000", startedTo: "2000", shortest: "0", longest: "1000" },
  });

  expect(await res.json()).toMatchObject({ selected: 2, others: 0 });
});

it("compares nothing when no trace is selected", async () => {
  const res = await api.traces.common.$get({
    query: { startedFrom: "0", startedTo: "1", shortest: "0", longest: "1" },
  });

  expect(await res.json()).toEqual({ selected: 0, others: 0, attributes: [] });
});

it("finds how long an operation usually takes in other traces", async () => {
  const { tracer, finishedSpans } = createSdk();
  for (const milliseconds of [1, 3, 2]) {
    tracer.startSpan("GET /", { startTime: [1, 0] }).end([1, milliseconds * 1_000_000]);
  }
  const current = tracer.startSpan("GET /", { startTime: [1, 0] });
  current.end([9, 0]);
  await exportSpans("protobuf", url, await finishedSpans());

  const { traceId } = current.spanContext();
  const res = await api["usual-duration"].$get({
    query: { service: "my-service", name: "GET /", traceId },
  });

  expect(await res.json()).toEqual({ calls: 3, medianNano: "2000000" });
});

it("lists services in the order they arrived", async () => {
  for (const service of ["web", "checkout", "web"]) {
    const { tracer, finishedSpans } = createSdk(service);
    tracer.startSpan("span").end();
    await exportSpans("protobuf", url, await finishedSpans());
  }

  const res = await api.services.$get();

  expect(await res.json()).toEqual({ services: ["web", "checkout"] });
});

it("counts the spans of one trace", async () => {
  const { tracer, finishedSpans } = createSdk();
  const span = tracer.startSpan("GET /");
  span.end();
  await exportSpans("protobuf", url, await finishedSpans());

  const { traceId } = span.spanContext();
  const count = await api.traces[":traceId"]["span-count"].$get({ param: { traceId } });
  const missing = await api.traces[":traceId"]["span-count"].$get({ param: { traceId: "none" } });

  expect(await count.json()).toEqual({ spanCount: 1 });
  expect(await missing.json()).toEqual({ spanCount: 0 });
});

it("deletes every trace", async () => {
  const { tracer, finishedSpans } = createSdk();
  tracer.startSpan("span").end();
  await exportSpans("protobuf", url, await finishedSpans());

  const res = await api.data.$delete();

  expect(res.status).toBe(204);
  expect(await listTraces()).toEqual([]);
});

it("deletes the traces that arrived first when there are too many spans", async () => {
  const { tracer, finishedSpans } = createSdk();
  const parent = tracer.startSpan("first");
  tracer.startSpan("child", {}, trace.setSpan(ROOT_CONTEXT, parent)).end();
  parent.end();
  tracer.startSpan("second", { startTime: [2, 0] }).end();
  tracer.startSpan("third", { startTime: [1, 0] }).end();
  await exportSpans("protobuf", url, await finishedSpans());

  deleteOldTraces(db, DEFAULT_PROJECT_ID, 4);
  expect(await listTraces()).toHaveLength(3);

  deleteOldTraces(db, DEFAULT_PROJECT_ID, 2);
  expect(await listNames({})).toEqual(["second", "third"]);
});

it("refuses requests addressed to another host", async () => {
  const res = await createApp(db).request("http://example.com/api/traces");
  expect(res.status).toBe(403);
});
