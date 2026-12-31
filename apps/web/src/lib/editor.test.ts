import { expect, test } from "vitest";
import { editorUrl, findLocation } from "./editor.ts";

test("finds the file in frames of different languages", () => {
  expect(findLocation("    at charge (src/charges.ts:21:22)")).toEqual({
    path: "src/charges.ts",
    line: "21",
    column: "22",
  });
  expect(findLocation("    at async file:///app/src/server.ts:64:5")?.path).toBe(
    "/app/src/server.ts",
  );
  expect(findLocation('  File "/app/shop/orders.py", line 12, in place')).toEqual({
    path: "/app/shop/orders.py",
    line: "12",
    column: "1",
  });
  expect(findLocation("    at load (/Users/me/My App/src/x.ts:3:4)")?.path).toBe(
    "/Users/me/My App/src/x.ts",
  );
  expect(findLocation("    at /Users/me/My App/src/x.ts:3:4")?.path).toBe(
    "/Users/me/My App/src/x.ts",
  );
  expect(findLocation("\t/app/main.go:33 +0x1d")?.line).toBe("33");
  expect(findLocation("at C:\\shop\\app.cs:7")?.path).toBe("C:\\shop\\app.cs");
});

test("skips frames without a local file", () => {
  expect(findLocation("at node:internal/process/task_queues:105:5")).toBeNull();
  expect(findLocation("at com.shop.Orders.place(Orders.java)")).toBeNull();
  expect(findLocation("at App (http://localhost:5173/src/app.tsx:10:3)")).toBeNull();
});

test("builds a link for the chosen editor", () => {
  const location = { path: "src/a b.ts", line: "3", column: "4" };

  expect(editorUrl(location, { editor: "vscode", folder: "/shop/" })).toBe(
    "vscode://file/shop/src/a%20b.ts:3:4",
  );
  expect(editorUrl(location, { editor: "idea", folder: "/shop" })).toBe(
    "idea://open?file=%2Fshop%2Fsrc%2Fa%20b.ts&line=3&column=4",
  );
  expect(editorUrl(location, { editor: "zed", folder: "" })).toBeNull();
  expect(editorUrl({ ...location, path: "C:\\shop\\a.cs" }, { editor: "cursor", folder: "" })).toBe(
    "cursor://file/C:/shop/a.cs:3:4",
  );
});
