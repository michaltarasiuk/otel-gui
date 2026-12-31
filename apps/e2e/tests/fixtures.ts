import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { test as base } from "@e2e-dev/web";
import type { Browser } from "@e2e-dev/web";
import type { Locator } from "e2e";
import { PROJECT_HEADER } from "../../api/src/constants.ts";
import { createSdk, exportSpans } from "../../api/src/test/otel.ts";

const seedPath = fileURLToPath(new URL("../../api/src/seed.ts", import.meta.url));
const run = promisify(execFile);

interface Fixtures {
  project: string;
  open: (path: string) => Promise<void>;
  seed: () => Promise<void>;
  send: (sdk: ReturnType<typeof createSdk>, project?: string) => Promise<void>;
}

export const test = base.extend<Fixtures>({
  project: async ({}, use) => {
    await use(randomUUID());
  },
  open: async ({ app, project }, use) => {
    await use(async (path) => {
      const address = new URL(path, app.baseUrl);
      address.searchParams.set("project", project);
      await app.open(address.href);
    });
  },
  seed: async ({ app, project }, use) => {
    const { port } = new URL(app.baseUrl ?? "");
    await use(async () => {
      await run("node", [seedPath, "--project", project], {
        env: { ...process.env, PORT: port },
      });
    });
  },
  send: async ({ app, project: ownProject }, use) => {
    const { href } = new URL("/v1/traces", app.baseUrl);
    await use(async (sdk, project = ownProject) => {
      await exportSpans("json", href, await sdk.finishedSpans(), { [PROJECT_HEADER]: project });
    });
  },
});

export async function dragAcross(browser: Browser, chart: Locator, from: number, to: number) {
  const { x, y, width, height } = (await chart.boundingBox())!;
  await browser.mouse.move(x + width * from, y + height * from);
  await browser.mouse.down();
  await browser.mouse.move(x + width * to, y + height * to);
  await browser.mouse.up();
}

export async function clickAt(browser: Browser, { x, y }: { x: number; y: number }) {
  await browser.mouse.move(x, y);
  await browser.mouse.down();
  await browser.mouse.up();
}
