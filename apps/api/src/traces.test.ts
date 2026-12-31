import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { create, createRegistry, fromBinary, toBinary, toJson } from "@bufbuild/protobuf";
import type { MessageInitShape } from "@bufbuild/protobuf";
import { ROOT_CONTEXT, SpanStatusCode, trace } from "@opentelemetry/api";
import type { Span, Tracer } from "@opentelemetry/api";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { openDatabase } from "./db.ts";
import { BadRequestSchema } from "./gen/google/rpc/error_details_pb.js";
import { StatusSchema } from "./gen/google/rpc/status_pb.js";
import {
  ExportTraceServiceRequestSchema,
  ExportTraceServiceResponseSchema,
} from "./gen/opentelemetry/proto/collector/trace/v1/trace_service_pb.js";
import type { SpanSchema } from "./gen/opentelemetry/proto/trace/v1/trace_pb.js";
import { createReceiver } from "./receiver.ts";
import { tracesSignal } from "./signals.ts";
import { createSdk, exportSpans } from "./test/otel.ts";
import { startServer } from "./test/server.ts";

let db: ReturnType<typeof openDatabase>;

beforeEach(() => {
  db = openDatabase(":memory:");
  return () => db.close();
});

function storedSpans() {
  return db.prepare("SELECT * FROM spans ORDER BY rowid").all();
}

function startChild(tracer: Tracer, parent: Span) {
  return tracer.startSpan("child", {}, trace.setSpan(ROOT_CONTEXT, parent));
}

describe.each(["json", "protobuf"] as const)(
  "spans sent by the OpenTelemetry SDK as %s",
  (format) => {
    let url: string;

    beforeEach(async () => {
      const { origin, close } = await startServer(db);
      url = `${origin}/v1/traces`;
      return close;
    });

    it("stores a parent and its child", async () => {
      const { tracer, finishedSpans } = createSdk();
      const parent = tracer.startSpan("parent");
      const child = startChild(tracer, parent);
      parent.end();
      child.end();

      await exportSpans(format, url, await finishedSpans());

      const { traceId, spanId } = parent.spanContext();
      expect(storedSpans()).toMatchObject([
        { name: "parent", trace_id: traceId, parent_span_id: null, service: "my-service" },
        { name: "child", trace_id: traceId, parent_span_id: spanId, service: "my-service" },
      ]);
    });

    it("stores a child before its parent arrives", async () => {
      const { tracer, finishedSpans } = createSdk();
      const parent = tracer.startSpan("parent");
      startChild(tracer, parent).end();

      await exportSpans(format, url, await finishedSpans());

      expect(storedSpans()).toMatchObject([
        { name: "child", parent_span_id: parent.spanContext().spanId },
      ]);
    });

    it("stores an error with its exception", async () => {
      const { tracer, finishedSpans } = createSdk();
      const span = tracer.startSpan("span");
      span.recordException(new Error("something broke"));
      span.setStatus({ code: SpanStatusCode.ERROR });
      span.end();

      await exportSpans(format, url, await finishedSpans());

      expect(storedSpans()).toMatchObject([
        { status_code: 2n, events: expect.stringContaining("something broke") },
      ]);
    });

    it("keeps every type of attribute", async () => {
      const { tracer, finishedSpans } = createSdk();
      const attributes = { text: "", integer: 0, decimal: 1.5, boolean: false, list: ["a", "b"] };
      tracer.startSpan("span", { attributes }).end();

      await exportSpans(format, url, await finishedSpans());

      const [span] = storedSpans() as [{ attributes: string }];
      expect(JSON.parse(span.attributes)).toEqual([
        { key: "text", value: { stringValue: "" } },
        { key: "integer", value: { intValue: "0" } },
        { key: "decimal", value: { doubleValue: 1.5 } },
        { key: "boolean", value: { boolValue: false } },
        {
          key: "list",
          value: { arrayValue: { values: [{ stringValue: "a" }, { stringValue: "b" }] } },
        },
      ]);
    });

    it("stores a link to another span", async () => {
      const { tracer, finishedSpans } = createSdk();
      const other = tracer.startSpan("other").spanContext();
      tracer.startSpan("span", { links: [{ context: other }] }).end();

      await exportSpans(format, url, await finishedSpans());

      const [span] = storedSpans() as [{ links: string }];
      expect(JSON.parse(span.links)).toMatchObject([
        { traceId: other.traceId, spanId: other.spanId },
      ]);
    });

    it("keeps a span that lasts one nanosecond exact", async () => {
      const { tracer, finishedSpans } = createSdk();
      const seconds = Date.parse("2026-01-01T00:00:00Z") / 1000;
      tracer.startSpan("span", { startTime: [seconds, 1] }).end([seconds, 2]);

      await exportSpans(format, url, await finishedSpans());

      expect(storedSpans()).toMatchObject([
        {
          start_time_unix_nano: BigInt(seconds) * 1_000_000_000n + 1n,
          end_time_unix_nano: BigInt(seconds) * 1_000_000_000n + 2n,
        },
      ]);
    });

    it("keeps one row per span when the exporter retries", async () => {
      const { tracer, finishedSpans } = createSdk();
      tracer.startSpan("span").end();
      const spans = await finishedSpans();

      await exportSpans(format, url, spans);
      await exportSpans(format, url, spans);

      expect(storedSpans()).toHaveLength(1);
    });

    it("stores 3000 gzipped spans", async () => {
      vi.stubEnv("OTEL_EXPORTER_OTLP_COMPRESSION", "gzip");
      const { tracer, finishedSpans } = createSdk();
      for (let i = 0; i < 3000; i += 1) tracer.startSpan("span").end();

      await exportSpans(format, url, await finishedSpans());
      vi.unstubAllEnvs();

      expect(storedSpans()).toHaveLength(3000);
    });
  },
);

const VALID_SPAN = {
  traceId: "a".repeat(32),
  spanId: "b".repeat(16),
  name: "span",
  startTimeUnixNano: "1",
  endTimeUnixNano: "2",
};

function withSpans(...spans: object[]) {
  return JSON.stringify({ resourceSpans: [{ scopeSpans: [{ spans }] }] });
}

function post(body: RequestInit["body"], headers = {}, maxBodyBytes?: number) {
  return createReceiver(tracesSignal(db), maxBodyBytes).request("/", {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body,
  });
}

async function postProtobuf(...spans: MessageInitShape<typeof SpanSchema>[]) {
  const request = create(ExportTraceServiceRequestSchema, {
    resourceSpans: [{ scopeSpans: [{ spans }] }],
  });
  const res = await post(toBinary(ExportTraceServiceRequestSchema, request), {
    "content-type": "application/x-protobuf",
  });
  return { status: res.status, body: new Uint8Array(await res.arrayBuffer()) };
}

describe("requests the SDK never sends", () => {
  it("accepts an empty request", async () => {
    const res = await post("{}");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({});
  });

  it("accepts a content type with a charset", async () => {
    const res = await post("{}", { "content-type": "Application/JSON; charset=utf-8" });
    expect(res.status).toBe(200);
  });

  it("keeps timestamps sent as plain numbers exact", async () => {
    const body = withSpans({ ...VALID_SPAN, endTimeUnixNano: "9007199254740993" });
    await post(body.replace('"9007199254740993"', "9007199254740993"));

    expect(storedSpans()).toMatchObject([{ end_time_unix_nano: 9007199254740993n }]);
  });

  it.each([
    ['{"intValue":5.0}', { intValue: "5" }],
    ['{"intValue":1e3}', { intValue: "1000" }],
    ['{"doubleValue":"1.5"}', { doubleValue: 1.5 }],
  ])("accepts the number format %s", async (sent, stored) => {
    const body = withSpans({ ...VALID_SPAN, attributes: [{ key: "number", value: "VALUE" }] });
    await post(body.replace('"VALUE"', sent));

    const attributes = JSON.stringify([{ key: "number", value: stored }]);
    expect(storedSpans()).toMatchObject([{ attributes }]);
  });

  it("handles a missing service name and an all-zero parent id", async () => {
    await post(withSpans({ ...VALID_SPAN, parentSpanId: "0".repeat(16) }));

    expect(storedSpans()).toMatchObject([{ service: "unknown_service", parent_span_id: null }]);
  });

  it("ignores unknown fields", async () => {
    const res = await post(withSpans({ ...VALID_SPAN, unknownField: 1 }));
    expect(res.status).toBe(200);
  });

  it("treats an empty service name as missing", async () => {
    const resource = { attributes: [{ key: "service.name", value: { stringValue: "" } }] };
    const scopeSpans = [{ spans: [VALID_SPAN] }];
    await post(JSON.stringify({ resourceSpans: [{ resource, scopeSpans }] }));

    expect(storedSpans()).toMatchObject([{ service: "unknown_service" }]);
  });

  it.each(["startTimeUnixNano", "endTimeUnixNano"])("rejects a span without %s", async (field) => {
    const res = await post(withSpans({ ...VALID_SPAN, [field]: undefined }));
    expect(res.status).toBe(400);
  });

  it("updates a span that is sent again with changes", async () => {
    await post(withSpans(VALID_SPAN));
    await post(withSpans({ ...VALID_SPAN, name: "renamed" }));

    expect(storedSpans()).toMatchObject([{ name: "renamed" }]);
  });

  it("stores the valid spans and reports the rejected ones", async () => {
    const res = await post(withSpans(VALID_SPAN, { ...VALID_SPAN, spanId: "invalid" }));

    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ partialSuccess: { rejectedSpans: "1" } });
    expect(storedSpans()).toHaveLength(1);
  });

  it("names the invalid field when every span is rejected", async () => {
    const res = await post(withSpans({ ...VALID_SPAN, spanId: "invalid" }));

    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({
      details: [{ fieldViolations: [{ field: "resourceSpans[0].scopeSpans[0].spans[0].spanId" }] }],
    });
  });

  it("reports at most 20 problems", async () => {
    const invalidSpans = Array.from({ length: 21 }, () => ({ ...VALID_SPAN, spanId: "invalid" }));
    const res = await post(withSpans(...invalidSpans));
    const { details } = (await res.json()) as { details: [{ fieldViolations: unknown[] }] };
    expect(details[0].fieldViolations).toHaveLength(20);
  });

  it("asks the exporter to retry while the database is locked", async () => {
    const directory = mkdtempSync(join(tmpdir(), "otel-gui-"));
    const path = join(directory, "traces.db");
    const locked = openDatabase(path);
    const other = openDatabase(path);
    locked.pragma("busy_timeout = 0");
    other.exec("BEGIN IMMEDIATE");

    const res = await createReceiver(tracesSignal(locked)).request("/", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: withSpans(VALID_SPAN),
    });

    locked.close();
    other.close();
    rmSync(directory, { recursive: true });
    expect(res.status).toBe(503);
  });

  it.each([
    ["broken JSON", 400, "{", {}],
    ["the wrong shape", 400, '{"resourceSpans":1}', {}],
    ["corrupt gzip", 400, "not gzip", { "content-encoding": "gzip" }],
    ["an unknown encoding", 415, "{}", { "content-encoding": "br" }],
    ["plain text", 415, "{}", { "content-type": "text/plain" }],
  ])("rejects %s with %i", async (_, status, body, headers) => {
    const res = await post(body, headers);
    expect(res.status).toBe(status);
    expect(await res.json()).toMatchObject({ message: expect.any(String) });
  });

  it("answers protobuf requests in protobuf", async () => {
    const headers = { "content-type": "application/x-protobuf" };
    const accepted = await post("", headers);
    expect(accepted.status).toBe(200);
    expect(accepted.headers.get("content-type")).toBe("application/x-protobuf");
    expect(await accepted.text()).toBe("");

    const rejected = await post("not protobuf", headers);
    expect(rejected.status).toBe(400);
    expect(rejected.headers.get("content-type")).toBe("application/x-protobuf");
    expect(await rejected.text()).toContain("Cannot decode the request");
  });

  it("reports rejected spans in protobuf", async () => {
    const valid = {
      traceId: new Uint8Array(16).fill(1),
      spanId: new Uint8Array(8).fill(1),
      startTimeUnixNano: 1n,
      endTimeUnixNano: 2n,
    };
    const invalid = { ...valid, spanId: new Uint8Array() };

    const partial = await postProtobuf(valid, invalid);
    expect(partial.status).toBe(200);
    expect(fromBinary(ExportTraceServiceResponseSchema, partial.body)).toMatchObject({
      partialSuccess: { rejectedSpans: 1n },
    });

    const rejected = await postProtobuf(invalid);
    expect(rejected.status).toBe(400);
    const status = fromBinary(StatusSchema, rejected.body);
    const registry = createRegistry(BadRequestSchema);
    expect(toJson(StatusSchema, status, { registry })).toMatchObject({
      details: [{ fieldViolations: [{ field: "resourceSpans[0].scopeSpans[0].spans[0].spanId" }] }],
    });
  });

  it("reports an unexpected error with 500", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    db.close();

    const res = await post(withSpans(VALID_SPAN));
    consoleError.mockRestore();

    expect(res.status).toBe(500);
  });

  it("limits the body size before and after decompression", async () => {
    const maxBodyBytes = 100;
    const tooLarge = " ".repeat(maxBodyBytes + 1);
    const gzipped = gzipSync(tooLarge);
    expect(gzipped.length).toBeLessThan(maxBodyBytes);

    expect((await post(tooLarge, {}, maxBodyBytes)).status).toBe(413);
    expect((await post(gzipped, { "content-encoding": "gzip" }, maxBodyBytes)).status).toBe(413);
  });
});
