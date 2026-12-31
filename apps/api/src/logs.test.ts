import { ROOT_CONTEXT, trace } from "@opentelemetry/api";
import type { AnyValue } from "@opentelemetry/api-logs";
import { hc } from "hono/client";
import type { InferRequestType } from "hono/client";
import { beforeEach, describe, expect, it } from "vitest";
import type { AppType } from "./app.ts";
import { openDatabase } from "./db.ts";
import { DEFAULT_PROJECT_ID } from "./constants.ts";
import { deleteOldLogs } from "./log-store.ts";
import { createLogSdk, createSdk, exportLogs } from "./test/otel.ts";
import { startServer } from "./test/server.ts";

type LogsQuery = InferRequestType<typeof api.logs.$get>["query"];

let db: ReturnType<typeof openDatabase>;
let url: string;
let api: ReturnType<typeof hc<AppType>>["api"];

beforeEach(async () => {
  db = openDatabase(":memory:");
  const { origin, close } = await startServer(db);
  url = `${origin}/v1/logs`;
  api = hc<AppType>(origin).api;
  return () => {
    close();
    db.close();
  };
});

async function listLogs(query: LogsQuery = {}) {
  const res = await api.logs.$get({ query });
  if (!res.ok) throw new Error(`API responded with ${res.status}`);
  return (await res.json()).logs;
}

async function listBodies(query: LogsQuery = {}) {
  return (await listLogs(query)).map(({ body }) => body);
}

function sendJson(logRecord: object) {
  return fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ resourceLogs: [{ scopeLogs: [{ logRecords: [logRecord] }] }] }),
  });
}

describe.each(["json", "protobuf"] as const)(
  "logs sent by the OpenTelemetry SDK as %s",
  (format) => {
    it("keeps a log with its span", async () => {
      const span = createSdk().tracer.startSpan("GET /");
      const { logger, finishedLogs } = createLogSdk();
      logger.emit({
        timestamp: [2, 0],
        severityNumber: 17,
        severityText: "ERROR",
        body: "payment failed",
        attributes: { attempt: 2 },
        context: trace.setSpan(ROOT_CONTEXT, span),
      });

      await exportLogs(format, url, await finishedLogs());

      const { traceId, spanId } = span.spanContext();
      expect(await listLogs()).toMatchObject([
        {
          timeUnixNano: "2000000000",
          severity: 17,
          severityText: "ERROR",
          body: "payment failed",
          service: "my-service",
          traceId,
          spanId,
          attributes: [{ key: "attempt", value: { intValue: "2" } }],
        },
      ]);
    });

    it.each<[AnyValue, string]>([
      [{ user: "Jan", tries: [1, 2] }, '{"user":"Jan","tries":[1,2]}'],
      [12, "12"],
      [undefined, ""],
    ])("shows the body %j as text", async (body, text) => {
      const { logger, finishedLogs } = createLogSdk();
      logger.emit({ body });

      await exportLogs(format, url, await finishedLogs());

      expect(await listBodies()).toEqual([text]);
    });
  },
);

it("reads the severity from its name when there is no number", async () => {
  await sendJson({ timeUnixNano: "1", severityText: "Warning" });

  expect(await listLogs()).toMatchObject([{ severity: 13 }]);
});

it("uses the time a log was observed when it has no time of its own", async () => {
  await sendJson({ observedTimeUnixNano: "5" });

  expect(await listLogs()).toMatchObject([{ timeUnixNano: "5" }]);
});

it("rejects a log from an impossible time", async () => {
  const res = await sendJson({ timeUnixNano: "18446744073709551615" });

  expect(res.status).toBe(400);
  expect(await res.json()).toMatchObject({ message: expect.stringContaining("timeUnixNano") });
});

describe("a few logs", () => {
  beforeEach(async () => {
    const web = createLogSdk("web");
    web.logger.emit({ timestamp: [1, 0], severityNumber: 9, body: "Started" });
    web.logger.emit({
      timestamp: [2, 0],
      severityNumber: 13,
      body: "Slow query",
      attributes: { table: "users" },
    });
    const other = createLogSdk("api");
    other.logger.emit({ timestamp: [3, 0], severityNumber: 17, body: "Failed" });
    await exportLogs("protobuf", url, [
      ...(await web.finishedLogs()),
      ...(await other.finishedLogs()),
    ]);
  });

  it("lists the newest first", async () => {
    expect(await listBodies()).toEqual(["Failed", "Slow query", "Started"]);
    expect(await listBodies({ limit: "1" })).toEqual(["Failed"]);
  });

  it.each<[LogsQuery, string[]]>([
    [{ query: "slow" }, ["Slow query"]],
    [{ query: "table=users" }, ["Slow query"]],
    [{ query: "slow table=orders" }, []],
    [{ minSeverity: "13" }, ["Failed", "Slow query"]],
    [{ service: "web" }, ["Slow query", "Started"]],
    [{ from: "2000", to: "3000" }, ["Slow query"]],
  ])("filters by %j", async (query, bodies) => {
    expect(await listBodies(query)).toEqual(bodies);
  });

  it("counts them over time by severity", async () => {
    const res = await api.logs.histogram.$get({ query: { from: "1000", to: "4000" } });
    if (!res.ok) throw new Error(`API responded with ${res.status}`);
    const { histogram } = await res.json();

    expect(histogram?.buckets).toEqual([
      { start: 1000, errors: 0, warnings: 0, others: 1 },
      { start: 2000, errors: 0, warnings: 1, others: 0 },
      { start: 3000, errors: 1, warnings: 0, others: 0 },
    ]);
  });

  it("deletes the logs that arrived first when there are too many", async () => {
    deleteOldLogs(db, DEFAULT_PROJECT_ID, 2);

    expect(await listBodies()).toEqual(["Failed", "Slow query"]);
  });

  it("clears them together with everything else", async () => {
    await api.data.$delete();

    expect(await listBodies()).toEqual([]);
    expect(await (await api.services.$get()).json()).toEqual({ services: [] });
  });
});

it("puts similar logs in one row", async () => {
  await sendJson({
    timeUnixNano: "1000000000",
    severityNumber: 9,
    body: { stringValue: "Order 1" },
  });
  await sendJson({
    timeUnixNano: "3000000000",
    severityNumber: 9,
    body: { stringValue: "Order 2" },
  });
  await sendJson({
    timeUnixNano: "2000000000",
    severityNumber: 17,
    body: { stringValue: "Order 3" },
  });

  const res = await api.logs.patterns.$get({ query: {} });
  if (!res.ok) throw new Error(`API responded with ${res.status}`);
  const { patterns } = await res.json();

  expect(patterns).toMatchObject([
    {
      pattern: "Order *",
      severity: 9,
      count: 2,
      firstSeen: "1000000000",
      lastSeen: "3000000000",
      newest: [{ message: "Order 2" }, { message: "Order 1" }],
    },
    { pattern: "Order *", severity: 17, count: 1 },
  ]);
});
