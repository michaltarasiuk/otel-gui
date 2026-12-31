import { expect } from "e2e";
import { test } from "./fixtures.ts";

test("a trace opens from the list and zooms to a span", async ({ open, screen, browser, seed }) => {
  await seed();
  await open("/");
  await screen.getByRole("link", "prices.refresh").tap();
  const row = screen.getByRole("row", /^SELECT suppliers/);
  const position = () =>
    browser.evaluate(
      () => document.querySelectorAll('[role="row"]')[2]!.getBoundingClientRect().top,
    );

  await expect(row).toBeVisible();
  const top = await position();
  await row.tap();

  const details = screen.getByRole("region", "Span details");
  await expect(details).toBeVisible();
  expect(await position()).toBe(top);

  const timeline = screen.getByRole("columnheader", "Timeline");
  await expect(timeline).toContainText("4 s");
  await browser.keyboard.press("f");
  await expect(timeline).not.toContainText("4 s");

  await browser.keyboard.press("Escape");
  await expect(details).toBeHidden();
  await browser.keyboard.press("Escape");
  await expect(timeline).toContainText("4 s");
});

test("every view of a trace opens the details of a span", async ({ open, screen, seed }) => {
  await seed();
  await open("/");
  await screen.getByRole("link", "GET /checkout").tap();
  const details = screen.getByRole("region", "Span details");

  await screen.getByRole("button", "Flame graph").tap();
  await screen.getByRole("button", /^fraud\.score/).tap();
  await expect(details.getByRole("heading", "fraud.score")).toBeVisible();

  await screen.getByRole("button", "Operations").tap();
  await expect(screen.getByRole("row", /^SELECT products catalog 24 /)).toBeVisible();
  await screen.getByRole("button", "tax.estimate").tap();
  await expect(details.getByRole("heading", "tax.estimate")).toBeVisible();
});

test("AI calls show their tokens and messages", async ({ open, screen, seed }) => {
  await seed();
  await open("/");
  await screen.getByRole("link", "POST /assistant").tap();
  await screen.getByRole("button", "AI calls").tap();
  await expect(screen.getByRole("row", /^Total 1,547 96/)).toBeVisible();

  await screen.getByRole("button", "chat claude-sonnet-5-6").first().tap();
  await expect(
    screen.getByRole("region", "Span details").getByText(/Where is my order 1042\?/),
  ).toBeVisible();
});

test("a hint leads to the repeated query", async ({ open, screen, seed }) => {
  await seed();
  await open("/");
  await screen.getByRole("link", "GET /checkout").tap();
  await screen.getByRole("button", /^Hints/).tap();
  await screen.getByRole("button", /^SELECT products ran 24 times/).tap();

  await expect(
    screen.getByRole("region", "Span details").getByRole("heading", "SELECT products ×24"),
  ).toBeVisible();
});

test("filters and search step through matching spans", async ({ open, screen, seed }) => {
  await seed();
  await open("/");
  await screen.getByRole("link", "GET /checkout").tap();
  const search = screen.getByLabel("Find spans");
  const other = screen.getByRole("row", /^tax\.estimate/);
  await expect(other).toBeVisible();

  await search.fill("score");
  await expect(screen.getByText("1 match")).toBeVisible();
  await search.press("Enter");
  await expect(screen.getByText("1 of 1")).toBeVisible();
  await expect(
    screen.getByRole("region", "Span details").getByRole("heading", "fraud.score"),
  ).toBeVisible();
  await screen.getByRole("button", "Hide others").tap();
  await expect(other).toBeHidden();

  await search.fill("");
  await expect(other).toBeVisible();
  await screen.getByRole("button", /^Critical path/).tap();
  await expect(other).toBeHidden();
  await expect(screen.getByRole("row", /^fraud\.score/)).toBeVisible();
});

test("a pinned trace stays when everything is cleared", async ({ open, screen, seed }) => {
  const clear = async () => {
    await screen.getByRole("button", "Clear").tap();
    await screen.getByRole("button", "Delete all").tap();
  };
  const pinned = screen.getByRole("link", "prices.refresh");
  await seed();
  await open("/");
  await pinned.tap();
  await screen.getByRole("button", "Pin the trace").tap();
  await screen.getByLabel("Note").fill("keep");
  await screen.getByRole("button", "Pin").tap();
  await expect(screen.getByRole("button", "Pinned")).toBeVisible();

  await screen.getByRole("link", "Traces").tap();
  await clear();
  await expect(screen.getByRole("link", "GET /checkout")).toBeHidden();
  await expect(screen.getByRole("row", /prices\.refresh keep/)).toBeVisible();

  await pinned.tap();
  await screen.getByRole("button", "Pinned").tap();
  await screen.getByRole("button", "Unpin").tap();
  await expect(screen.getByRole("button", "Pin the trace")).toBeVisible();
  await screen.getByRole("link", "Traces").tap();
  await clear();
  await expect(screen.getByRole("heading", "No traces yet")).toBeVisible();
});

test("two traces are compared both ways", async ({ open, screen, seed }) => {
  await seed();
  await open("/");
  await screen.getByRole("link", "GET /cart").first().tap();
  await screen.getByRole("button", "Compare").tap();
  await screen.getByRole("link", /171 ms$/).tap();

  await expect(screen.getByRole("heading", "Compare GET /cart")).toBeVisible();
  await expect(screen.getByText("The second took 15.0 ms less (8%).")).toBeVisible();

  await screen.getByRole("link", "Swap").tap();
  await expect(screen.getByText("The second took 15.0 ms longer (9%).")).toBeVisible();
});
