import type { Database } from "better-sqlite3";
import { DEFAULT_PROJECT_ID, upsertSpans } from "./db.ts";
import {
  ExportTraceServiceRequestSchema,
  ExportTraceServiceResponseSchema,
} from "./gen/opentelemetry/proto/collector/trace/v1/trace_service_pb.js";
import { parseTraces } from "./otlp.ts";
import { createReceiver } from "./receiver.ts";

export function createTracesApp(db: Database, maxBodyBytes?: number) {
  return createReceiver(
    {
      requestSchema: ExportTraceServiceRequestSchema,
      responseSchema: ExportTraceServiceResponseSchema,
      rejectedField: "rejectedSpans",
      noun: "spans",
      store(request) {
        const { spans, rejectedSpans, violations } = parseTraces(request);
        upsertSpans(db, DEFAULT_PROJECT_ID, spans);
        return { accepted: spans.length, rejected: rejectedSpans, violations };
      },
    },
    maxBodyBytes,
  );
}
