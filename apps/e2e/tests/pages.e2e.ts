import { expect } from "e2e";
import { test } from "./fixtures.ts";

const PAGES = [
  { path: "/", empty: "No traces yet" },
  { path: "/logs", empty: "No logs yet" },
  { path: "/metrics", empty: "No metrics yet" },
  { path: "/errors", empty: "No errors" },
  { path: "/queries", empty: "No database queries" },
  { path: "/services", empty: "No calls in this time" },
];

for (const { path, empty } of PAGES) {
  test(`${path} fills the window with and without data`, async ({ app, screen, browser, seed }) => {
    const spaceUnderFooter = () =>
      browser.evaluate(
        () => window.innerHeight - document.querySelector("footer")!.getBoundingClientRect().bottom,
      );

    await app.open(path);
    await expect(screen.getByRole("heading", empty)).toBeVisible();
    expect(await spaceUnderFooter()).toBe(0);

    await seed();
    await expect(screen.getByRole("heading", empty)).toBeHidden();
    expect(await spaceUnderFooter()).toBe(0);
  });
}

test("an unknown address says so", async ({ app, screen }) => {
  await app.open("/nonsense");
  await expect(screen.getByRole("heading", "Page not found")).toBeVisible();
});

test("clearing deletes everything", async ({ app, screen, seed }) => {
  await seed();
  await app.open("/logs");
  await screen.getByRole("button", "Clear").tap();
  await screen.getByRole("button", "Delete all").tap();

  await expect(screen.getByRole("heading", "No logs yet")).toBeVisible();
  await screen.getByRole("link", "Traces").tap();
  await expect(screen.getByRole("heading", "No traces yet")).toBeVisible();
});
