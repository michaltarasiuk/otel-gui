import { expect } from "e2e";
import { test } from "./fixtures.ts";

test("a log leads to its trace", async ({ open, screen, seed }) => {
  await seed();
  await open("/logs");
  await screen.getByRole("button", "Slow query on cart_items").tap();
  await screen.getByRole("link", "Open its trace").tap();

  await expect(screen.getByRole("heading", "GET /checkout")).toBeVisible();
  await expect(screen.getByRole("region", "Span details")).toBeVisible();
});

test("level and service narrow the logs", async ({ open, screen, seed }) => {
  const failure = screen.getByRole("button", /^Charge failed/);
  const warning = screen.getByRole("button", "Slow query on cart_items");
  await seed();
  await open("/logs");
  await expect(warning).toBeVisible();

  await screen.getByRole("button", "Errors").tap();
  await expect(warning).toBeHidden();
  await expect(failure).toBeVisible();

  await screen.getByLabel("Service").selectOption("checkout");
  await expect(failure).toBeHidden();
  await screen.getByRole("button", "All levels").tap();
  await expect(warning).toBeVisible();
});

test("similar logs share a row that leads to their traces", async ({ open, screen, seed }) => {
  await seed();
  await open("/logs");
  await expect(screen.getByRole("button", "Order confirmation sent")).toHaveCount(2);

  await screen.getByRole("button", "Group similar").tap();
  await screen.getByRole("button", "Order confirmation sent").tap();
  const links = screen
    .getByRole("region", "Similar logs")
    .getByRole("link", "Order confirmation sent");
  await expect(links).toHaveCount(2);

  await links.first().tap();
  await expect(screen.getByRole("heading", "orders process")).toBeVisible();
});

test("paused logs wait", async ({ open, screen, seed }) => {
  const logs = screen.getByRole("button", "Slow query on cart_items");
  await seed();
  await open("/logs");
  await expect(logs).toHaveCount(1);
  await screen.getByRole("button", "Pause").tap();

  await seed();

  await expect(screen.getByRole("status").filter({ hasText: /^[1-9]\d* new$/ })).toBeVisible();
  await expect(logs).toHaveCount(1);
  await screen.getByRole("button", "Pause").tap();
  await expect(logs).toHaveCount(2);
});
