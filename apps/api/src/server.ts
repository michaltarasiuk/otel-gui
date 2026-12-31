import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { serve } from "@hono/node-server";
import { LOOPBACK_HOST } from "./constants.ts";
import { DEFAULT_PROJECT_ID, deleteOldTraces, openDatabase } from "./db.ts";
import { env } from "./env.ts";
import { deleteOldLogs } from "./log-store.ts";
import { createRoot } from "./root.ts";

const CLEANUP_MS = 60_000;

mkdirSync(dirname(env.DATABASE_PATH), { recursive: true });
const db = openDatabase(env.DATABASE_PATH);
const root = createRoot(db);

setInterval(() => {
  deleteOldTraces(db, DEFAULT_PROJECT_ID, env.MAX_SPANS);
  deleteOldLogs(db, DEFAULT_PROJECT_ID, env.MAX_LOGS);
}, CLEANUP_MS);

serve({ fetch: root.fetch, hostname: LOOPBACK_HOST, port: env.PORT }, (info) => {
  console.log(`api listening on http://${LOOPBACK_HOST}:${info.port}`);
});
