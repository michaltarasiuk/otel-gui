import type { Database } from "better-sqlite3";
import { DEFAULT_PROJECT_ID } from "./db.ts";
import {
  ExportMetricsServiceRequestSchema,
  ExportMetricsServiceResponseSchema,
} from "./gen/opentelemetry/proto/collector/metrics/v1/metrics_service_pb.js";
import { insertPoints } from "./metric-store.ts";
import { parseMetrics } from "./otlp-metrics.ts";
import { createReceiver } from "./receiver.ts";

export function createMetricsApp(db: Database, maxBodyBytes?: number) {
  return createReceiver(
    {
      requestSchema: ExportMetricsServiceRequestSchema,
      responseSchema: ExportMetricsServiceResponseSchema,
      rejectedField: "rejectedDataPoints",
      noun: "data points",
      store(request) {
        const { points, rejectedPoints, violations } = parseMetrics(request);
        insertPoints(db, DEFAULT_PROJECT_ID, points);
        return { accepted: points.length, rejected: rejectedPoints, violations };
      },
    },
    maxBodyBytes,
  );
}
