import { join } from "node:path";
import { serveStatic } from "@hono/node-server/serve-static";
import type { Database } from "better-sqlite3";
import { Hono } from "hono";
import { cors } from "hono/cors";
import { createApp } from "./app.ts";
import { createMcp } from "./mcp.ts";
import { LOCAL_HOSTNAMES } from "./middleware.ts";
import { createReceiver } from "./receiver.ts";
import { logsSignal, metricsSignal, tracesSignal } from "./signals.ts";

interface RootOptions {
  webRoot?: string;
  allowedOrigins?: string[];
}

export function createRoot(db: Database, { webRoot, allowedOrigins = [] }: RootOptions = {}) {
  const root = new Hono()
    .route("/", createApp(db))
    .use(
      "/v1/*",
      cors({
        origin: (origin) =>
          isLocalOrigin(origin) || allowedOrigins.includes(origin) ? origin : null,
        allowMethods: ["POST"],
      }),
    )
    .route("/v1/traces", createReceiver(tracesSignal(db)))
    .route("/v1/logs", createReceiver(logsSignal(db)))
    .route("/v1/metrics", createReceiver(metricsSignal(db)))
    .route("/mcp", createMcp(db))
    .all("/v1/*", (c) => c.notFound())
    .all("/api/*", (c) => c.notFound());

  if (webRoot !== undefined) {
    root.use("*", serveStatic({ root: webRoot }));
    root.get("*", serveStatic({ path: join(webRoot, "index.html") }));
  }
  return root;
}

function isLocalOrigin(origin: string) {
  const hostname = URL.parse(origin)?.hostname ?? "";
  return LOCAL_HOSTNAMES.has(hostname) || hostname.endsWith(".localhost");
}
