import { expect, it } from "vitest";
import { app } from "./app.ts";

it("reports health", async () => {
  const res = await app.request("/api/health");
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ status: "ok" });
});
