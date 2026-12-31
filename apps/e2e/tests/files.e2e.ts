import { readFile } from "node:fs/promises";
import { setTimeout } from "node:timers/promises";
import { expect } from "e2e";
import { createSdk } from "../../api/src/test/otel.ts";
import { test } from "./fixtures.ts";

const SLOW_RESPONSE_MS = 1000;

test("a trace saved as JSON comes back with its logs, even slow ones", async ({
  open,
  screen,
  browser,
  seed,
}) => {
  await browser.route(/\/api\/logs\?/, async (route) => {
    await setTimeout(SLOW_RESPONSE_MS);
    await route.continue();
  });
  await seed();
  await open("/");
  await screen.getByRole("link", "GET /checkout").tap();
  const status = screen.getByRole("contentinfo");
  await expect(status).toContainText("Critical path");
  const saved = (await status.textContent())!;
  await screen.getByRole("button", "Save the trace to a file").tap();
  const file = await browser.waitForDownload(() =>
    screen.getByRole("button", "Save as JSON").tap(),
  );

  await screen.getByRole("link", "Traces").tap();
  await screen.getByRole("button", "Clear").tap();
  await screen.getByRole("button", "Delete all").tap();
  await expect(screen.getByRole("heading", "No traces yet")).toBeVisible();
  await screen.getByLabel("File with traces").setInputFiles(file.absolutePath);

  await expect(screen.getByRole("heading", "GET /checkout")).toBeVisible();
  await expect(status).toHaveText(saved);
  await screen.getByRole("link", "Logs").tap();
  await expect(screen.getByRole("button", "Slow query on cart_items")).toBeVisible();
});

test("a file without traces is refused", async ({ open, screen }) => {
  await open("/");
  await screen.getByLabel("File with traces").setInputFiles({
    name: "empty.json",
    mimeType: "application/json",
    buffer: Buffer.from("{}"),
  });

  await expect(screen.getByRole("heading", "Couldn't import the file")).toBeVisible();
  await expect(screen.getByText("There are no OpenTelemetry traces in this file.")).toBeVisible();
});

test("a trace saved as HTML hides secrets unless asked not to", async ({
  open,
  screen,
  browser,
  send,
}) => {
  const save = async () => {
    const file = await browser.waitForDownload(() =>
      screen.getByRole("button", "Save as HTML").tap(),
    );
    return readFile(file.absolutePath, "utf8");
  };
  const sdk = createSdk();
  sdk.tracer
    .startSpan("span", { attributes: { password: "secret-value", kept: "kept-value" } })
    .end();
  await send(sdk);
  await open("/");
  await screen.getByRole("link", "span").tap();

  await screen.getByRole("button", "Save the trace to a file").tap();
  const hidden = await save();
  expect(hidden).toContain("kept-value");
  expect(hidden).not.toContain("secret-value");

  await screen.getByRole("button", "Save the trace to a file").tap();
  await screen.getByLabel("Hide passwords, tokens and emails").uncheck();
  expect(await save()).toContain("secret-value");
});
