import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { test as base } from "@e2e-dev/web";

const seedPath = fileURLToPath(new URL("../../api/src/seed.ts", import.meta.url));
const run = promisify(execFile);

export const test = base.extend<{ emptied: void; seed: () => Promise<void> }>({
  emptied: [
    async ({ app }, use) => {
      await fetch(new URL("/api/data", app.baseUrl), { method: "DELETE" });
      await use();
    },
    { auto: true },
  ],
  seed: async ({ app }, use) => {
    const { port } = new URL(app.baseUrl ?? "");
    await use(async () => {
      await run("node", [seedPath], { env: { ...process.env, PORT: port } });
    });
  },
});
