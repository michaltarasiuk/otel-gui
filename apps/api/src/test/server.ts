import { once } from "node:events";
import type { AddressInfo } from "node:net";
import { serve } from "@hono/node-server";
import type { Database } from "better-sqlite3";
import { LOOPBACK_HOST } from "../constants.ts";
import { createRoot } from "../root.ts";

export async function startServer(db: Database) {
  const server = serve({ fetch: createRoot(db).fetch, hostname: LOOPBACK_HOST, port: 0 });
  await once(server, "listening");
  const { port } = server.address() as AddressInfo;
  return {
    origin: `http://${LOOPBACK_HOST}:${port}`,
    close() {
      server.close();
    },
  };
}
