import { web } from "@e2e-dev/web";
import { defineConfig } from "e2e";

export default defineConfig({
  workers: 4,
  fullyParallel: true,
  assertionTimeout: 15_000,
  targets: [
    {
      engine: web({ viewport: { width: 1440, height: 900 } }),
      app: {
        url: "http://127.0.0.1:0",
        permissions: { "clipboard-read": "grant", "clipboard-write": "grant" },
        command: {
          executable: "node",
          args: ["src/server.ts"],
          cwd: "../api",
          env: { PORT: "{port}", GRPC_PORT: "0", DATABASE_PATH: ":memory:" },
        },
      },
    },
  ],
});
