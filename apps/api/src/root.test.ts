import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach, expect, it } from "vitest";
import { openDatabase } from "./db.ts";
import { PROJECT_HEADER } from "./constants.ts";
import { createRoot } from "./root.ts";

const LOCAL = "http://localhost:4318";

let db: ReturnType<typeof openDatabase>;
let webRoot: string;

beforeEach(() => {
  db = openDatabase(":memory:");
  webRoot = mkdtempSync(join(tmpdir(), "otel-gui-"));
  mkdirSync(join(webRoot, "assets"));
  writeFileSync(join(webRoot, "index.html"), "<title>page</title>");
  writeFileSync(join(webRoot, "assets/app.js"), "script");
  return () => {
    db.close();
    rmSync(webRoot, { recursive: true });
  };
});

function preflight(root: ReturnType<typeof createRoot>, origin: string) {
  return root.request(`${LOCAL}/v1/traces`, {
    method: "OPTIONS",
    headers: {
      origin,
      "access-control-request-method": "POST",
      "access-control-request-headers": "content-type",
    },
  });
}

it("serves the web app next to the API", async () => {
  const root = createRoot(db, { webRoot });

  expect(await (await root.request(`${LOCAL}/assets/app.js`)).text()).toBe("script");
  expect(await (await root.request(`${LOCAL}/traces/abc?span=1`)).text()).toContain("page");
  expect(await (await root.request(`${LOCAL}/api/health`)).json()).toMatchObject({
    status: "ok",
  });
});

it.each(["/api/unknown", "/v1/unknown", "/v1/traces"])(
  "doesn't answer GET %s with the web app",
  async (path) => {
    const res = await createRoot(db, { webRoot }).request(`${LOCAL}${path}`);
    expect(res.status).toBe(404);
  },
);

it("accepts data from pages on this computer and allowed addresses only", async () => {
  const root = createRoot(db, { allowedOrigins: ["https://dev.example.com"] });
  const allowed = async (origin: string) =>
    (await preflight(root, origin)).headers.get("access-control-allow-origin");

  expect(await allowed("http://localhost:3000")).toBe("http://localhost:3000");
  expect(await allowed("http://shop.localhost:3000")).toBe("http://shop.localhost:3000");
  expect(await allowed("https://dev.example.com")).toBe("https://dev.example.com");
  expect(await allowed("https://example.com")).toBeNull();
  expect(await allowed("http://localhost.example.com")).toBeNull();
});

it("keeps projects apart", async () => {
  const root = createRoot(db);
  const shop = { [PROJECT_HEADER]: "shop" };
  const span = {
    traceId: "a".repeat(32),
    spanId: "b".repeat(16),
    name: "checkout",
    startTimeUnixNano: "1",
    endTimeUnixNano: "2",
  };
  const res = await root.request(`${LOCAL}/v1/traces`, {
    method: "POST",
    headers: { "content-type": "application/json", ...shop },
    body: JSON.stringify({ resourceSpans: [{ scopeSpans: [{ spans: [span] }] }] }),
  });
  expect(res.status).toBe(200);

  const read = async (path: string, headers = {}) =>
    (await root.request(`${LOCAL}/api${path}`, { headers })).json();
  expect(await read("/projects")).toEqual({ projects: ["local", "shop"] });
  expect(await read("/traces")).toEqual({ traces: [] });
  expect(await read("/traces", shop)).toMatchObject({ traces: [{ name: "checkout" }] });

  await root.request(`${LOCAL}/api/data`, { method: "DELETE" });
  expect(await read("/traces", shop)).toMatchObject({ traces: [{ name: "checkout" }] });
});

it("rejects a project name that can't be shown", async () => {
  const res = await createRoot(db).request(`${LOCAL}/api/traces`, {
    headers: { [PROJECT_HEADER]: "a b/c" },
  });
  expect(res.status).toBe(400);
});
