import { ROOT_CONTEXT, trace } from "@opentelemetry/api";
import { hc } from "hono/client";
import { beforeEach, expect, it } from "vitest";
import type { AppType } from "./app.ts";
import { DEFAULT_PROJECT_ID } from "./constants.ts";
import { deleteOldTraces, openDatabase } from "./db.ts";
import { deleteOldLogs } from "./log-store.ts";
import { createLogSdk, createSdk, exportLogs, exportSpans } from "./test/otel.ts";
import { startServer } from "./test/server.ts";

let db: ReturnType<typeof openDatabase>;
let origin: string;
let api: ReturnType<typeof hc<AppType>>["api"];

beforeEach(async () => {
  db = openDatabase(":memory:");
  const server = await startServer(db);
  origin = server.origin;
  api = hc<AppType>(origin).api;
  return () => {
    server.close();
    db.close();
  };
});

async function sendTrace(name: string) {
  const { tracer, finishedSpans } = createSdk(name);
  const { logger, finishedLogs } = createLogSdk(name);
  const span = tracer.startSpan(name);
  logger.emit({ body: name, context: trace.setSpan(ROOT_CONTEXT, span) });
  span.end();
  await exportSpans("json", `${origin}/v1/traces`, await finishedSpans());
  await exportLogs("json", `${origin}/v1/logs`, await finishedLogs());
  return span.spanContext().traceId;
}

function pin(traceId: string, note = "") {
  return api.traces[":traceId"].pin.$put({ param: { traceId }, json: { note } });
}

async function storedNames(pinned?: "true") {
  const traces = await api.traces.$get({ query: { pinned } });
  const logs = await api.logs.$get({ query: {} });
  if (!traces.ok || !logs.ok) throw new Error("API responded with an error");
  return {
    traces: (await traces.json()).traces.map(({ name }) => name),
    logs: (await logs.json()).logs.map(({ body }) => body),
    services: (await (await api.services.$get()).json()).services,
  };
}

const PINNED_ONLY = { traces: ["pinned"], logs: ["pinned"], services: ["pinned"] };

it("keeps a pinned trace and its logs when everything is cleared", async () => {
  await pin(await sendTrace("pinned"));
  await sendTrace("other");

  await api.data.$delete();

  expect(await storedNames()).toEqual(PINNED_ONLY);
});

it("keeps a pinned trace and its logs when old data is deleted", async () => {
  await pin(await sendTrace("pinned"));
  await sendTrace("other");

  deleteOldTraces(db, DEFAULT_PROJECT_ID, 0);
  deleteOldLogs(db, DEFAULT_PROJECT_ID, 0);

  expect(await storedNames()).toMatchObject({ traces: ["pinned"], logs: ["pinned"] });
});

it("lists pinned traces, changes a note and unpins", async () => {
  const traceId = await sendTrace("pinned");
  await sendTrace("other");
  await pin(traceId, "slow");
  await pin(traceId, "slow after the deploy");

  expect((await storedNames("true")).traces).toEqual(["pinned"]);
  expect(await (await api.pins.$get()).json()).toEqual({
    pins: [{ traceId, note: "slow after the deploy" }],
  });

  await api.traces[":traceId"].pin.$delete({ param: { traceId } });

  expect((await storedNames("true")).traces).toEqual([]);
});
