import { SpanStatusCode } from "@opentelemetry/api";
import { expect } from "e2e";
import { createSdk } from "../../api/src/test/otel.ts";
import { test } from "./fixtures.ts";

const NOTICE_TIMEOUT_MS = 20_000;

test("an error leads to the span that failed", async ({ open, screen, seed }) => {
  await seed();
  await open("/errors");
  await screen.getByRole("button", /^TimeoutError/).tap();
  const details = screen.getByRole("region", "Error details");
  await expect(details).toContainText("src/gateway.ts:48:17");
  await details.getByRole("listitem").getByRole("link").tap();

  await expect(screen.getByRole("heading", "GET /checkout")).toBeVisible();
  await expect(screen.getByRole("region", "Span details")).toContainText("TimeoutError");
});

test("a new error is announced and opens", async ({ open, screen, send }) => {
  await open("/logs");
  await expect(screen.getByRole("heading", "No logs yet")).toBeVisible();
  const sdk = createSdk();
  const span = sdk.tracer.startSpan("span");
  span.recordException(new Error("broken"));
  span.setStatus({ code: SpanStatusCode.ERROR });
  span.end();
  await send(sdk);

  await expect(screen.getByText("New error in my-service")).toBeVisible({
    timeout: NOTICE_TIMEOUT_MS,
  });
  await screen.getByRole("button", "Open").tap();
  await expect(screen.getByRole("region", "Error details")).toContainText("broken");
});

test("a repeated query leads to its trace", async ({ open, screen, seed }) => {
  await seed();
  await open("/queries");
  await screen.getByRole("button", /FROM products/).tap();
  const details = screen.getByRole("region", "Query details");
  await expect(details).toContainText("ran it 26 times");
  await details.getByRole("link", "One trace").tap();

  await expect(screen.getByRole("heading", "POST /v1/orders")).toBeVisible();
});

test("an operation of a service leads to its traces", async ({ open, screen, seed }) => {
  await seed();
  await open("/services");
  await screen.getByRole("button", "web").tap();
  await screen.getByRole("region", "Service details").getByRole("link", "GET /orders/:id").tap();

  await expect(screen.getByLabel("Find traces")).toHaveValue(/orders/);
  await expect(screen.getByRole("link", "GET /orders/:id")).toBeVisible();
  await expect(screen.getByRole("link", "GET /checkout")).toBeHidden();
});

test("two versions of a service are compared", async ({ open, screen, seed }) => {
  await seed();
  await open("/services");
  await screen.getByRole("button", "web").tap();
  await screen.getByRole("button", "Compare versions").tap();

  await expect(screen.getByLabel("Before")).toHaveValue("1.4.1");
  await expect(screen.getByLabel("After")).toHaveValue("1.4.2");
  await expect(screen.getByRole("row", /^GET \/cart 2 → 1 /)).toBeVisible();

  await screen.getByLabel("Before").selectOption("1.4.2");
  await expect(screen.getByRole("row", /^GET \/cart 1 → 1 /)).toBeVisible();
});

test("the map shows who calls whom and opens a service", async ({ open, screen, seed }) => {
  await seed();
  await open("/services");
  await screen.getByRole("button", "Map").tap();
  const calls = screen.getByRole("list", "Calls between services");
  await expect(
    calls.getByRole("listitem").filter({ hasText: /checkout calls payments/ }),
  ).toBeVisible();

  await screen.getByRole("button", /^payments/).tap();
  await expect(
    screen.getByRole("region", "Service details").getByRole("link", "POST /charges"),
  ).toBeVisible();
});
