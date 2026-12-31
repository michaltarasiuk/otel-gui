import { expect } from "e2e";
import { test } from "./fixtures.ts";

test("new traces appear on their own", async ({ app, screen, seed }) => {
  await app.open("/");
  await expect(screen.getByRole("heading", "No traces yet")).toBeVisible();

  await seed();

  await expect(screen.getByRole("link", "prices.refresh")).toBeVisible();
});

test("a paused list waits", async ({ app, screen, seed }) => {
  await seed();
  await app.open("/");
  const checkouts = screen.getByRole("link", "GET /checkout");
  const before = await checkouts.count();
  await screen.getByRole("button", "Pause").tap();

  await seed();

  await expect(screen.getByRole("status").filter({ hasText: /^[1-9]\d* new$/ })).toBeVisible();
  await expect(checkouts).toHaveCount(before);
});

test("search and the error filter narrow the list", async ({ app, screen, seed }) => {
  await seed();
  await app.open("/");
  await expect(screen.getByRole("link", "POST /login")).toBeVisible();

  await screen.getByRole("button", "With errors").tap();
  await expect(screen.getByRole("link", "POST /login")).toBeHidden();
  await expect(screen.getByRole("link", "charge.retry")).toBeVisible();

  await screen.getByLabel("Find traces").fill("checkout");
  await expect(screen.getByRole("link", "charge.retry")).toBeHidden();
  await screen.getByLabel("Find traces").fill("nonsense");
  await expect(screen.getByRole("heading", "No matching traces")).toBeVisible();
});

test("a trace opens from the list and zooms to a span", async ({ app, screen, browser, seed }) => {
  await seed();
  await app.open("/");
  await screen.getByRole("link", "prices.refresh").tap();
  const row = screen.getByRole("row", /^SELECT suppliers/);
  const position = () =>
    browser.evaluate(
      () => document.querySelectorAll('[role="row"]')[2]!.getBoundingClientRect().top,
    );

  await expect(row).toBeVisible();
  const top = await position();
  await row.tap();

  await expect(screen.getByRole("region", "Span details")).toBeVisible();
  expect(await position()).toBe(top);

  const timeline = screen.getByRole("columnheader", "Timeline");
  await expect(timeline).toContainText("4 s");
  await browser.keyboard.press("f");
  await expect(timeline).not.toContainText("4 s");
});

test("a log leads to its trace", async ({ app, screen, seed }) => {
  await seed();
  await app.open("/logs");
  await screen.getByRole("button", /^Slow query on cart_items/).tap();
  await screen.getByRole("link", "Open its trace").tap();

  await expect(screen.getByRole("heading", "GET /checkout")).toBeVisible();
  await expect(screen.getByRole("region", "Span details")).toBeVisible();
});

test("a point on the duration chart opens its trace", async ({ app, screen, browser, seed }) => {
  await seed();
  await app.open("/?chart=duration");
  await screen.getByRole("button", "Pause").tap();
  await expect(screen.getByRole("link", "prices.refresh")).toBeVisible();
  const point = await browser.evaluate(() => {
    const path = document.querySelector<SVGPathElement>('[role="img"] svg path.stroke-error')!;
    const { x, y } = path.getPointAtLength(0).matrixTransform(path.getScreenCTM()!);
    return { x, y };
  });

  await browser.mouse.move(point.x, point.y);
  await browser.mouse.down();
  await browser.mouse.up();

  await expect(browser).toHaveURL(/\/traces\/[0-9a-f]{32}/);
  await expect(screen.getByLabel("Spans")).toBeVisible();
});
