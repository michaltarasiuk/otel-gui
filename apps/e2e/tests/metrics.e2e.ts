import { expect } from "e2e";
import { clickAt, test } from "./fixtures.ts";

test("a metric is split by an attribute", async ({ open, screen, seed }) => {
  await seed();
  await open("/metrics");
  await screen.getByRole("link", /^shop\.orders/).tap();
  await expect(screen.getByRole("heading", "shop.orders")).toBeVisible();
  await screen.getByLabel("Split by").selectOption("payment.method");

  for (const method of ["card", "blik", "transfer"]) {
    await expect(screen.getByRole("row", new RegExp(`^${method} `))).toBeVisible();
  }
});

test("a marked point of a metric opens its trace", async ({ open, screen, browser, seed }) => {
  await seed();
  await open("/metrics?name=http.server.request.duration");
  await expect(screen.getByRole("img", "http.server.request.duration over time")).toBeVisible();
  const point = await browser.evaluate(() => {
    const marker = document.querySelector('[role="img"] span.rotate-45')!;
    const { x, y, width, height } = marker.getBoundingClientRect();
    return { x: x + width / 2, y: y + height / 2 };
  });

  await clickAt(browser, point);

  await expect(browser).toHaveURL(/\/traces\/[0-9a-f]{32}/);
  await expect(screen.getByRole("region", "Span details")).toBeVisible();
});
