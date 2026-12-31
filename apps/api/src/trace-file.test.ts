import { ROOT_CONTEXT, SpanStatusCode, trace } from "@opentelemetry/api";
import { SeverityNumber } from "@opentelemetry/api-logs";
import { hc } from "hono/client";
import { expect, it } from "vitest";
import type { AppType } from "./app.ts";
import { openDatabase } from "./db.ts";
import { createLogSdk, createSdk, exportLogs, exportSpans } from "./test/otel.ts";
import { startServer } from "./test/server.ts";
import { toOtlp } from "./trace-file.ts";

it("brings a trace and its logs back from a file", async () => {
  const db = openDatabase(":memory:");
  const { origin, close } = await startServer(db);
  const { api } = hc<AppType>(origin);
  const { tracer, finishedSpans } = createSdk();
  const parent = tracer.startSpan("parent", { startTime: [1000, 0] });
  const inParent = trace.setSpan(ROOT_CONTEXT, parent);
  const child = tracer.startSpan(
    "child",
    {
      startTime: [1000, 5],
      attributes: { text: "a", whole: 1, half: 0.5, yes: true, list: ["x", "y"] },
      links: [{ context: parent.spanContext(), attributes: { why: "retry" } }],
    },
    inParent,
  );
  child.recordException(new Error("Boom"), [1001, 0]);
  child.setStatus({ code: SpanStatusCode.ERROR, message: "Boom" });
  child.end([1001, 0]);
  parent.end([1002, 0]);
  await exportSpans("protobuf", `${origin}/v1/traces`, await finishedSpans());
  const { logger, finishedLogs } = createLogSdk();
  logger.emit({
    timestamp: [1001, 0],
    severityNumber: SeverityNumber.ERROR,
    body: "It failed",
    context: inParent,
  });
  await exportLogs("protobuf", `${origin}/v1/logs`, await finishedLogs());
  const { traceId } = parent.spanContext();

  async function read() {
    const traceResponse = await api.traces[":traceId"].$get({ param: { traceId } });
    const logsResponse = await api.logs.$get({ query: { traceId } });
    if (!traceResponse.ok || !logsResponse.ok) throw new Error("API responded with an error");
    const { spans } = await traceResponse.json();
    const { logs } = await logsResponse.json();
    return { spans, logs };
  }

  const before = await read();
  await api.data.$delete();
  for (const signal of ["traces", "logs"]) {
    await fetch(`${origin}/v1/${signal}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(toOtlp(before.spans, before.logs)),
    });
  }

  expect(before.spans).toHaveLength(2);
  expect(before.logs).toHaveLength(1);
  expect(await read()).toEqual(before);
  close();
  db.close();
});
