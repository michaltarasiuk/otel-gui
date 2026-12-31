import { ROOT_CONTEXT, SpanStatusCode, trace } from "@opentelemetry/api";
import { hc } from "hono/client";
import { beforeEach, expect, it } from "vitest";
import type { AppType } from "./app.ts";
import { createApp } from "./app.ts";
import { openDatabase } from "./db.ts";
import { createSdk, exportSpans } from "./test/otel.ts";
import { startServer } from "./test/server.ts";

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

it("reports health", async () => {
  const res = await api.health.$get();
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ status: "ok" });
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

  const res = await api.traces.$get();

  expect(await res.json()).toEqual({
    traces: [
      {
        traceId: parent.spanContext().traceId,
        service: "my-service",
        name: "parent",
        startTimeUnixNano: "1000000000",
        durationNano: "3000000001",
        spanCount: 2,
        errorCount: 1,
      },
    ],
  });
});

it("lists the newest trace first", async () => {
  const { tracer, finishedSpans } = createSdk();
  tracer.startSpan("older", { startTime: [1, 0] }).end([2, 0]);
  tracer.startSpan("newer", { startTime: [3, 0] }).end([4, 0]);
  await exportSpans("protobuf", url, await finishedSpans());

  const { traces } = await (await api.traces.$get()).json();

  expect(traces.map(({ name }) => name)).toEqual(["newer", "older"]);
});

it("lists only the newest 100 traces", async () => {
  const { tracer, finishedSpans } = createSdk();
  for (let second = 1; second <= 101; second++) {
    tracer.startSpan(`${second}`, { startTime: [second, 0] }).end([second, 1]);
  }
  await exportSpans("protobuf", url, await finishedSpans());

  const { traces } = await (await api.traces.$get()).json();

  expect(traces).toHaveLength(100);
  expect(traces.at(-1)?.name).toBe("2");
});

it("names a trace after its root, even when a child starts earlier", async () => {
  const { tracer, finishedSpans } = createSdk();
  const parent = tracer.startSpan("parent", { startTime: [2, 0] });
  const context = trace.setSpan(ROOT_CONTEXT, parent);
  tracer.startSpan("child", { startTime: [1, 0] }, context).end([3, 0]);
  parent.end([3, 0]);
  await exportSpans("protobuf", url, await finishedSpans());

  const { traces } = await (await api.traces.$get()).json();

  expect(traces).toMatchObject([{ name: "parent" }]);
});

it("names a trace after its earliest span while the root is missing", async () => {
  const { tracer, finishedSpans } = createSdk();
  const context = trace.setSpan(ROOT_CONTEXT, tracer.startSpan("parent"));
  tracer.startSpan("second", { startTime: [2, 0] }, context).end([3, 0]);
  tracer.startSpan("first", { startTime: [1, 0] }, context).end([3, 0]);
  await exportSpans("protobuf", url, await finishedSpans());

  const { traces } = await (await api.traces.$get()).json();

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
  const list = await api.traces.$get();
  const detail = await api.traces[":traceId"].$get({ param: { traceId } });

  expect(await list.json()).toMatchObject({ traces: [{ name: "parent", spanCount: 1 }] });
  expect(await detail.json()).toMatchObject({ spans: [{ name: "parent" }] });
});

it("refuses requests addressed to another host", async () => {
  const res = await createApp(db).request("http://example.com/api/traces");
  expect(res.status).toBe(403);
});
