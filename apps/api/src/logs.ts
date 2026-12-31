import type { Database } from "better-sqlite3";
import { DEFAULT_PROJECT_ID } from "./db.ts";
import {
  ExportLogsServiceRequestSchema,
  ExportLogsServiceResponseSchema,
} from "./gen/opentelemetry/proto/collector/logs/v1/logs_service_pb.js";
import { insertLogs } from "./log-store.ts";
import { parseLogs } from "./otlp-logs.ts";
import { createReceiver } from "./receiver.ts";

export function createLogsApp(db: Database, maxBodyBytes?: number) {
  return createReceiver(
    {
      requestSchema: ExportLogsServiceRequestSchema,
      responseSchema: ExportLogsServiceResponseSchema,
      rejectedField: "rejectedLogRecords",
      noun: "log records",
      store(request) {
        const { logs, rejectedLogs, violations } = parseLogs(request);
        insertLogs(db, DEFAULT_PROJECT_ID, logs);
        return { accepted: logs.length, rejected: rejectedLogs, violations };
      },
    },
    maxBodyBytes,
  );
}
