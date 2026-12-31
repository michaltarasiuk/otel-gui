import { expect } from "e2e";
import { createSdk } from "../../api/src/test/otel.ts";
import { clickAt, dragAcross, test } from "./fixtures.ts";

const MINUTE_MS = 60_000;

function sdkWithOldTrace() {
  const sdk = createSdk();
  const now = Date.now();
  const startTime = now - 10 * MINUTE_MS;
  sdk.tracer.startSpan("old", { startTime }).end(startTime + 1);
  sdk.tracer.startSpan("new", { startTime: now }).end(now + 1);
  return sdk;
}

test("new traces appear on their own", async ({ open, screen, seed }) => {
  await open("/");
  await expect(screen.getByRole("heading", "No traces yet")).toBeVisible();

  await seed();

  await expect(screen.getByRole("link", "prices.refresh")).toBeVisible();
});

test("new traces appear without an internet connection", async ({
  open,
  screen,
  browser,
  seed,
}) => {
  await open("/");
  await expect(screen.getByRole("heading", "No traces yet")).toBeVisible();
  await browser.evaluate(() => window.dispatchEvent(new Event("offline")));

  await seed();

  await expect(screen.getByRole("link", "prices.refresh")).toBeVisible();
});

test("a paused list waits", async ({ open, screen, seed }) => {
  await seed();
  await open("/");
  const checkouts = screen.getByRole("link", "GET /checkout");
  await expect(checkouts).toHaveCount(1);
  await screen.getByRole("button", "Pause").tap();

  await seed();

  await expect(screen.getByRole("status").filter({ hasText: /^[1-9]\d* new$/ })).toBeVisible();
  await expect(checkouts).toHaveCount(1);
  await screen.getByRole("button", "Pause").tap();
  await expect(checkouts).toHaveCount(2);
});

test("search and the error filter narrow the list", async ({ open, screen, seed }) => {
  await seed();
  await open("/");
  await expect(screen.getByRole("link", "POST /login")).toBeVisible();

  await screen.getByRole("button", "With errors").tap();
  await expect(screen.getByRole("link", "POST /login")).toBeHidden();
  await expect(screen.getByRole("link", "charge.retry")).toBeVisible();

  await screen.getByLabel("Find traces").fill("checkout");
  await expect(screen.getByRole("link", "charge.retry")).toBeHidden();
  await screen.getByLabel("Find traces").fill("nonsense");
  await expect(screen.getByRole("heading", "No matching traces")).toBeVisible();
});

test("filters survive a reload and a visit to a trace", async ({ open, screen, browser, seed }) => {
  const search = screen.getByLabel("Find traces");
  const isFiltered = async () => {
    await expect(search).toHaveValue("catalog");
    await expect(screen.getByRole("link", "prices.refresh")).toBeVisible();
    await expect(screen.getByRole("link", "POST /login")).toBeHidden();
  };
  await seed();
  await open("/");
  await search.fill("catalog");
  await isFiltered();

  await browser.reload();
  await isFiltered();

  await screen.getByRole("link", "prices.refresh").tap();
  await expect(screen.getByLabel("Spans")).toBeVisible();
  await browser.back();
  await isFiltered();

  await screen.getByRole("link", "prices.refresh").tap();
  await expect(screen.getByLabel("Spans")).toBeVisible();
  await screen.getByRole("link", "Traces").tap();
  await isFiltered();
});

test("a saved view brings its filters back", async ({ open, screen, browser, seed }) => {
  await seed();
  await open("/");
  await screen.getByRole("button", "With errors").tap();
  await screen.getByRole("button", "Views").tap();
  await screen.getByLabel("Name of the view").fill("failed");
  await screen.getByRole("button", "Save").tap();
  await browser.keyboard.press("Escape");
  await screen.getByRole("button", "With errors").tap();
  await expect(screen.getByRole("link", "POST /login")).toBeVisible();

  await browser.reload();
  await screen.getByRole("button", "Views").tap();
  await screen.getByRole("button", "failed").tap();
  await expect(screen.getByRole("link", "POST /login")).toBeHidden();
  await expect(screen.getByRole("link", "charge.retry")).toBeVisible();

  await screen.getByRole("button", "Views").tap();
  await screen.getByRole("button", "Delete failed").tap();
  await expect(screen.getByRole("button", "failed")).toBeHidden();
});

test("a time range hides older traces", async ({ open, screen, send }) => {
  await send(sdkWithOldTrace());
  await open("/");
  await expect(screen.getByRole("link", "old")).toBeVisible();

  await screen.getByRole("button", "5 min").tap();
  await expect(screen.getByRole("link", "old")).toBeHidden();
  await expect(screen.getByRole("link", "new")).toBeVisible();

  await screen.getByRole("button", "1 h").tap();
  await expect(screen.getByRole("link", "old")).toBeVisible();
});

test("dragging on the chart keeps the traces of that time", async ({
  open,
  screen,
  browser,
  send,
}) => {
  await send(sdkWithOldTrace());
  await open("/");
  await expect(screen.getByRole("link", "new")).toBeVisible();

  await dragAcross(browser, screen.getByRole("img", "Traces over time"), 0, 0.5);

  await expect(screen.getByRole("link", "new")).toBeHidden();
  await expect(screen.getByRole("link", "old")).toBeVisible();
});

test("a point on the duration chart opens its trace", async ({ open, screen, browser, seed }) => {
  await seed();
  await open("/?chart=duration");
  await screen.getByRole("button", "Pause").tap();
  await expect(screen.getByRole("link", "prices.refresh")).toBeVisible();
  await expect(browser.locator('[role="img"] svg path.stroke-error[d^="M"]')).toBeAttached();
  const point = await browser.evaluate(() => {
    const path = document.querySelector<SVGPathElement>('[role="img"] svg path.stroke-error')!;
    const { x, y } = path.getPointAtLength(0).matrixTransform(path.getScreenCTM()!);
    return { x, y };
  });

  await clickAt(browser, point);

  await expect(browser).toHaveURL(/\/traces\/[0-9a-f]{32}/);
  await expect(screen.getByLabel("Spans")).toBeVisible();
});

test("selected points show what sets their traces apart", async ({
  open,
  screen,
  browser,
  send,
}) => {
  const sdk = createSdk();
  const now = Date.now();
  const startTime = now - 10 * MINUTE_MS;
  sdk.tracer.startSpan("slow", { startTime, attributes: { cache: "miss" } }).end(startTime + 1000);
  sdk.tracer.startSpan("fast", { startTime: now, attributes: { cache: "hit" } }).end(now + 1);
  await send(sdk);
  await open("/?chart=duration");
  await expect(screen.getByRole("link", "fast")).toBeVisible();

  await dragAcross(browser, screen.getByRole("img", "How long each trace took, over time"), 0, 0.5);
  const common = screen.getByRole("region", "What the selected traces have in common");
  await expect(common).toContainText("1 selected, 1 others");
  await common.getByRole("button", "cache miss").tap();

  await expect(screen.getByRole("link", "fast")).toBeHidden();
  await expect(screen.getByRole("link", "slow")).toBeVisible();
});

test("the keyboard moves through the list and a trace", async ({ open, screen, browser, seed }) => {
  await seed();
  await open("/");
  const [first, second] = [
    screen.getByRole("link", "GET /checkout"),
    screen.getByRole("link", "GET /cart").first(),
  ];
  await expect(first).toBeVisible();
  await browser.keyboard.press("j");
  await expect(first).toBeFocused();
  await browser.keyboard.press("j");
  await expect(second).toBeFocused();
  await browser.keyboard.press("k");
  await expect(first).toBeFocused();
  await browser.keyboard.press("Enter");
  await expect(screen.getByRole("heading", "GET /checkout")).toBeVisible();
  await expect(screen.getByLabel("Spans")).toBeVisible();

  await browser.keyboard.press("]");
  await expect(screen.getByRole("heading", "GET /cart")).toBeVisible();
  await browser.keyboard.press("[");
  await expect(screen.getByRole("heading", "GET /checkout")).toBeVisible();
});

test("typing in the search runs no shortcuts", async ({ open, screen, browser, seed }) => {
  await seed();
  await open("/");
  const pause = screen.getByRole("button", "Pause");
  await expect(screen.getByRole("link", "GET /checkout")).toBeVisible();
  await browser.keyboard.press("p");
  await expect(pause).toHaveAttribute("aria-pressed", "true");
  await browser.keyboard.press("p");
  await expect(pause).toHaveAttribute("aria-pressed", "false");

  await browser.keyboard.press("/");
  await browser.keyboard.type("pep");

  await expect(screen.getByLabel("Find traces")).toHaveValue("pep");
  await expect(pause).toHaveAttribute("aria-pressed", "false");
  await expect(screen.getByRole("button", "With errors")).toHaveAttribute("aria-pressed", "false");
});
