import { once } from "node:events";
import type { AddressInfo } from "node:net";
import { serve } from "@hono/node-server";
import { ServerCredentials } from "@grpc/grpc-js";
import type { Database } from "better-sqlite3";
import { LOOPBACK_HOST } from "../constants.ts";
import { createGrpcServer } from "../grpc.ts";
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

export async function startGrpcServer(db: Database) {
  const server = createGrpcServer(db);
  const port = await new Promise<number>((resolve, reject) => {
    server.bindAsync(`${LOOPBACK_HOST}:0`, ServerCredentials.createInsecure(), (error, bound) =>
      error ? reject(error) : resolve(bound),
    );
  });
  return { url: `http://${LOOPBACK_HOST}:${port}`, close: () => server.forceShutdown() };
}
