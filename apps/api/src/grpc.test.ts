import { credentials, makeGenericClientConstructor, Metadata, status } from "@grpc/grpc-js";
import type { ServiceError } from "@grpc/grpc-js";
import { toBinary, fromJson } from "@bufbuild/protobuf";
import { OTLPLogExporter } from "@opentelemetry/exporter-logs-otlp-grpc";
import { OTLPTraceExporter } from "@opentelemetry/exporter-trace-otlp-grpc";
import { beforeEach, expect, it } from "vitest";
import { getSpans, listServices, openDatabase } from "./db.ts";
import { ExportTraceServiceRequestSchema } from "./gen/opentelemetry/proto/collector/trace/v1/trace_service_pb.js";
import { listLogs } from "./log-store.ts";
import { DEFAULT_PROJECT_ID, PROJECT_HEADER } from "./constants.ts";
import { createLogSdk, createSdk } from "./test/otel.ts";
import { startGrpcServer } from "./test/server.ts";

let db: ReturnType<typeof openDatabase>;
let url: string;

beforeEach(async () => {
  db = openDatabase(":memory:");
  const server = await startGrpcServer(db);
  ({ url } = server);
  return () => {
    server.close();
    db.close();
  };
});

async function sendSpan(metadata = new Metadata()) {
  const { tracer, finishedSpans } = createSdk();
  const span = tracer.startSpan("checkout");
  span.end();
  const spans = await finishedSpans();
  const exporter = new OTLPTraceExporter({ url, metadata });
  await new Promise<void>((resolve, reject) => {
    exporter.export(spans, ({ error }) => (error ? reject(error) : resolve()));
  });
  await exporter.shutdown();
  return span.spanContext().traceId;
}

it("stores spans and logs sent over gRPC", async () => {
  const traceId = await sendSpan();
  const { logger, finishedLogs } = createLogSdk();
  logger.emit({ body: "Paid" });
  const logs = await finishedLogs();
  const exporter = new OTLPLogExporter({ url });
  await new Promise<void>((resolve, reject) => {
    exporter.export(logs, ({ error }) => (error ? reject(error) : resolve()));
  });
  await exporter.shutdown();

  expect(getSpans(db, DEFAULT_PROJECT_ID, traceId)).toMatchObject([{ name: "checkout" }]);
  expect(listLogs(db, DEFAULT_PROJECT_ID, { query: "", minSeverity: 0, limit: 10 })).toMatchObject([
    { body: "Paid" },
  ]);
});

it("puts data in the project named in the metadata", async () => {
  const metadata = new Metadata();
  metadata.set(PROJECT_HEADER, "shop");
  await sendSpan(metadata);

  expect(listServices(db, DEFAULT_PROJECT_ID)).toEqual([]);
  expect(listServices(db, "shop")).toEqual(["my-service"]);
});

it("explains what is wrong with a request", async () => {
  const Client = makeGenericClientConstructor({}, "TraceService");
  const client = new Client(url.replace("http://", ""), credentials.createInsecure());
  const body = toBinary(
    ExportTraceServiceRequestSchema,
    fromJson(ExportTraceServiceRequestSchema, {
      resourceSpans: [{ scopeSpans: [{ spans: [{ name: "no ids" }] }] }],
    }),
  );
  const error = await new Promise<ServiceError | null>((resolve) => {
    client.makeUnaryRequest(
      "/opentelemetry.proto.collector.trace.v1.TraceService/Export",
      (bytes: Uint8Array) => Buffer.from(bytes),
      (bytes: Buffer) => bytes,
      body,
      resolve,
    );
  });
  client.close();

  expect(error).toMatchObject({ code: status.INVALID_ARGUMENT });
  expect(error?.details).toContain("spans[0].traceId");
});
