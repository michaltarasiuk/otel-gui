import { existsSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { ServerCredentials } from "@grpc/grpc-js";
import { serve } from "@hono/node-server";
import { LOOPBACK_HOST } from "./constants.ts";
import { deleteOldTraces, openDatabase } from "./db.ts";
import { env } from "./env.ts";
import { createGrpcServer } from "./grpc.ts";
import { deleteOldLogs } from "./log-store.ts";
import { deleteOldPoints } from "./metric-store.ts";
import { listProjects } from "./projects.ts";
import { createRoot } from "./root.ts";

const CLEANUP_MS = 60_000;
const WEB_ROOT = fileURLToPath(new URL("../../web/dist", import.meta.url));

mkdirSync(dirname(env.DATABASE_PATH), { recursive: true });
const db = openDatabase(env.DATABASE_PATH);
const isBuilt = existsSync(WEB_ROOT);
const root = createRoot(db, {
  webRoot: isBuilt ? WEB_ROOT : undefined,
  allowedOrigins: env.ALLOWED_ORIGINS,
});

function cleanUp() {
  try {
    for (const projectId of listProjects(db)) {
      deleteOldTraces(db, projectId, env.MAX_SPANS);
      deleteOldLogs(db, projectId, env.MAX_LOGS);
      deleteOldPoints(db, projectId, env.MAX_METRIC_POINTS);
    }
  } catch (error) {
    console.error("Couldn't delete old data, trying again in a minute.", error);
  }
}

setInterval(cleanUp, CLEANUP_MS);

serve({ fetch: root.fetch, hostname: LOOPBACK_HOST, port: env.PORT }, ({ port }) => {
  console.log(`Receiving OTLP over HTTP on http://${LOOPBACK_HOST}:${port}`);
  if (isBuilt) console.log(`Open http://localhost:${port}`);
});

createGrpcServer(db).bindAsync(
  `${LOOPBACK_HOST}:${env.GRPC_PORT}`,
  ServerCredentials.createInsecure(),
  (error, port) => {
    if (error) {
      console.warn(`Not receiving OTLP over gRPC, port ${env.GRPC_PORT} is in use.`);
    } else {
      console.log(`Receiving OTLP over gRPC on ${LOOPBACK_HOST}:${port}`);
    }
  },
);
