import { expect, test } from "vitest";
import { curlCommand } from "./curl.ts";

function text(key: string, stringValue: string) {
  return { key, value: { stringValue } };
}

test("repeats a client request with its headers", () => {
  const accept = {
    key: "http.request.header.accept",
    value: { arrayValue: { values: [{ stringValue: "it's/json" }] } },
  };

  expect(
    curlCommand({
      attributes: [
        text("http.request.method", "GET"),
        text("url.full", "https://example.com/orders?id=1&all=true"),
        accept,
      ],
    }),
  ).toBe(
    String.raw`curl -X GET 'https://example.com/orders?id=1&all=true' \
  -H 'accept: it'\''s/json'`,
  );
});

test("builds the address of a server request", () => {
  expect(
    curlCommand({
      attributes: [
        text("http.request.method", "POST"),
        text("server.address", "localhost"),
        { key: "server.port", value: { intValue: "3000" } },
        text("url.path", "/orders"),
      ],
    }),
  ).toBe("curl -X POST http://localhost:3000/orders");
});

test("skips spans that aren't HTTP requests", () => {
  expect(curlCommand({ attributes: [text("db.system.name", "postgresql")] })).toBeNull();
});
