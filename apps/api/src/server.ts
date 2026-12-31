import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { serve } from "@hono/node-server";
import { LOOPBACK_HOST } from "./constants.ts";
import { openDatabase } from "./db.ts";
import { env } from "./env.ts";
import { createRoot } from "./root.ts";

mkdirSync(dirname(env.DATABASE_PATH), { recursive: true });
const root = createRoot(openDatabase(env.DATABASE_PATH));

serve({ fetch: root.fetch, hostname: LOOPBACK_HOST, port: env.PORT }, (info) => {
  console.log(`api listening on http://${LOOPBACK_HOST}:${info.port}`);
});
