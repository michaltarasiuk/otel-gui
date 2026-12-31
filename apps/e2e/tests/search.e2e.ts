import { expect } from "e2e";
import { test } from "./fixtures.ts";

test("search finds pages, traces, logs and metrics", async ({ open, screen, browser, seed }) => {
  const find = async (text: string) => {
    await browser.keyboard.press("ControlOrMeta+k");
    await screen.getByRole("combobox", "Search everything").fill(text);
  };
  await seed();
  await open("/");
  await expect(screen.getByRole("link", "GET /checkout")).toBeVisible();

  await find("prices.refresh");
  await screen.getByRole("option", /^prices\.refresh/).tap();
  await expect(screen.getByRole("heading", "prices.refresh")).toBeVisible();

  await find("cart_items");
  await screen.getByRole("option", /^Slow query on cart_items/).tap();
  await expect(screen.getByRole("heading", "GET /checkout")).toBeVisible();
  await expect(screen.getByRole("region", "Span details")).toBeVisible();

  await find("shop.orders");
  await screen.getByRole("option", /^shop\.orders/).tap();
  await expect(screen.getByRole("heading", "shop.orders")).toBeVisible();

  await find("setup");
  await screen.getByRole("option", "Setup").tap();
  await expect(screen.getByRole("heading", "Setup")).toBeVisible();
});
