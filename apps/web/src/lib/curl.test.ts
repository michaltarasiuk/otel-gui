import { hideSpanSecrets } from "@otel-gui/api/hide-secrets";
import dedent from "dedent";
import { expect, test } from "vitest";
import { testSpan } from "#/test/spans.ts";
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
    dedent(String.raw`
      curl --globoff -X GET 'https://example.com/orders?id=1&all=true' \
        -H 'accept: it'\''s/json'
    `),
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
  ).toBe("curl --globoff -X POST http://localhost:3000/orders");
});

test("asks only for headers in a HEAD request", () => {
  expect(
    curlCommand({
      attributes: [text("http.request.method", "HEAD"), text("url.full", "https://example.com")],
    }),
  ).toBe("curl --globoff --head https://example.com");
});

test("skips spans that aren't HTTP requests", () => {
  expect(curlCommand({ attributes: [text("db.system.name", "postgresql")] })).toBeNull();
});

test("keeps its shape when secrets are hidden", () => {
  const attributes = [
    text("http.request.method", "GET"),
    text("url.full", "https://example.com/?token=abc&id=1"),
    {
      key: "http.request.header.authorization",
      value: { arrayValue: { values: [{ stringValue: "Bearer abcdefghijk" }] } },
    },
  ];

  expect(curlCommand(hideSpanSecrets(testSpan("get", null, 0, 1, { attributes })))).toBe(
    dedent(String.raw`
      curl --globoff -X GET 'https://example.com/?token=[hidden]&id=1' \
        -H 'authorization: [hidden]'
    `),
  );
});
