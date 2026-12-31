import type { Database } from "better-sqlite3";
import { Hono } from "hono";
import { createApp } from "./app.ts";
import { createLogsApp } from "./logs.ts";
import { createMetricsApp } from "./metrics.ts";
import { createTracesApp } from "./traces.ts";

export function createRoot(db: Database) {
  return new Hono()
    .route("/", createApp(db))
    .route("/v1/traces", createTracesApp(db))
    .route("/v1/logs", createLogsApp(db))
    .route("/v1/metrics", createMetricsApp(db));
}
