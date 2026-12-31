import type { Browser } from "@e2e-dev/web";
import { expect } from "e2e";
import { createSdk } from "../../api/src/test/otel.ts";
import { test } from "./fixtures.ts";

const LISTS = [
  { path: "/", empty: "No traces yet" },
  { path: "/logs", empty: "No logs yet" },
  { path: "/metrics", empty: "No metrics yet" },
  { path: "/errors", empty: "No errors" },
  { path: "/queries", empty: "No database queries" },
  { path: "/services", empty: "No calls in this time" },
];
const OTHER_PAGES = [
  { path: "/setup", heading: "Setup" },
  { path: "/compare", heading: "Choose two traces" },
  { path: "/traces/unknown", heading: "Trace not found" },
  { path: "/nonsense", heading: "Page not found" },
];

function spaceUnderFooter(browser: Browser) {
  return browser.evaluate(
    () => window.innerHeight - document.querySelector("footer")!.getBoundingClientRect().bottom,
  );
}

for (const { path, empty } of LISTS) {
  test(`${path} fills the window with and without data`, async ({
    open,
    screen,
    browser,
    seed,
  }) => {
    await open(path);
    await expect(screen.getByRole("heading", empty)).toBeVisible();
    expect(await spaceUnderFooter(browser)).toBe(0);

    await seed();
    await expect(screen.getByRole("heading", empty)).toBeHidden();
    expect(await spaceUnderFooter(browser)).toBe(0);
  });
}

for (const { path, heading } of OTHER_PAGES) {
  test(`${path} fills the window`, async ({ open, screen, browser }) => {
    await open(path);
    await expect(screen.getByRole("heading", heading)).toBeVisible();
    expect(await spaceUnderFooter(browser)).toBe(0);
  });
}

test("a trace and a comparison fill the window", async ({ open, screen, browser, seed }) => {
  await seed();
  await open("/");
  await screen.getByRole("link", "GET /cart").first().tap();
  await expect(screen.getByLabel("Spans")).toBeVisible();
  expect(await spaceUnderFooter(browser)).toBe(0);

  await screen.getByRole("button", "Compare").tap();
  await screen.getByRole("dialog").getByRole("link").first().tap();
  await expect(screen.getByRole("heading", "Compare GET /cart")).toBeVisible();
  expect(await spaceUnderFooter(browser)).toBe(0);
});

test("clearing deletes everything", async ({ open, screen, seed }) => {
  await seed();
  await open("/logs");
  await screen.getByRole("button", "Clear").tap();
  await screen.getByRole("button", "Delete all").tap();

  await expect(screen.getByRole("heading", "No logs yet")).toBeVisible();
  await screen.getByRole("link", "Traces").tap();
  await expect(screen.getByRole("heading", "No traces yet")).toBeVisible();
});

test("a lost connection keeps the list and recovers", async ({ open, screen, browser, seed }) => {
  await open("/");
  await expect(screen.getByRole("heading", "No traces yet")).toBeVisible();
  await browser.setNetwork("offline");
  await expect(screen.getByText("Can't reach the API, retrying")).toBeVisible();
  await expect(screen.getByRole("heading", "No traces yet")).toBeVisible();

  await seed();
  await browser.setNetwork("online");
  await expect(screen.getByRole("link", "prices.refresh")).toBeVisible();
  await expect(screen.getByText("Can't reach the API, retrying")).toBeHidden();
});

test("a page opened without the API fills in once it answers", async ({
  open,
  screen,
  browser,
  seed,
}) => {
  await seed();
  await browser.route(/\/api\//, (route) => route.abort());
  await open("/");
  await expect(screen.getByRole("heading", "Can't reach the API")).toBeVisible();

  await browser.unrouteAll();
  await expect(screen.getByRole("link", "prices.refresh")).toBeVisible();
});

test("projects are separate and can be switched", async ({ open, screen, project, send }) => {
  const other = `${project}-other`;
  const [ownSdk, otherSdk] = [createSdk(), createSdk()];
  ownSdk.tracer.startSpan("own").end();
  otherSdk.tracer.startSpan("other").end();
  await send(ownSdk);
  await send(otherSdk, other);

  await open("/");
  await expect(screen.getByRole("link", "own")).toBeVisible();
  await expect(screen.getByRole("link", "other")).toBeHidden();

  await screen.getByLabel("Project").selectOption(other);
  await expect(screen.getByRole("link", "other")).toBeVisible();
  await expect(screen.getByRole("link", "own")).toBeHidden();
});

test("the setup page shows code of the chosen language to copy", async ({
  open,
  screen,
  browser,
  project,
}) => {
  await open("/setup");
  await expect(screen.getByText(/npm install @opentelemetry\/api/)).toBeVisible();

  await screen.getByRole("button", "Python").tap();
  await expect(screen.getByText(/npm install @opentelemetry\/api/)).toBeHidden();
  await screen.getByRole("button", "Copy the Python code").last().tap();

  await expect(screen.getByRole("button", "Copied")).toBeVisible();
  const copied = await browser.evaluate(() => navigator.clipboard.readText());
  expect(copied).toContain("opentelemetry-instrument python app.py");
  expect(copied).toContain(`x-otel-gui-project=${project}`);
});
