import { Hono } from "hono";

// Keep routes chained: the web app's typed client is inferred from this expression.
export const app = new Hono().basePath("/api").get("/health", (c) => c.json({ status: "ok" }, 200));

export type AppType = typeof app;
