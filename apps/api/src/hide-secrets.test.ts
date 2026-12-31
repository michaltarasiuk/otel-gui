import { expect, it } from "vitest";
import { hideSecrets, hideSpanSecrets } from "./hide-secrets.ts";

it("hides secrets inside text", () => {
  expect(hideSecrets("Mail to ada@example.com failed")).toBe("Mail to [hidden] failed");
  expect(hideSecrets("GET /login?token=abc123&page=2")).toBe("GET /login?token=[hidden]&page=2");
  expect(hideSecrets('{"password":"hunter2","id":7}')).toBe('{"password":"[hidden]","id":7}');
  expect(hideSecrets("postgres://admin:hunter2@db:5432/shop")).toBe(
    "postgres://[hidden]@db:5432/shop",
  );
  expect(hideSecrets("Authorization: Bearer abcdef123456")).not.toContain("abcdef123456");
  expect(hideSecrets("jwt eyJhbGciOi.eyJzdWIiOi.c2lnbmF0dXJl")).toBe("jwt [hidden]");
});

it.each([
  [
    String.raw`{"body":"{\"password\":\"hunter2\",\"id\":7}"}`,
    String.raw`{"body":"{\"password\":\"[hidden]\",\"id\":7}"}`,
  ],
  ['{"password":"correct \\"horse\\" battery","id":7}', '{"password":"[hidden]","id":7}'],
  ["Cookie: theme=dark; session=abc\nHost: a", "Cookie: [hidden]\nHost: a"],
  ["Authorization: Token abcdef123456", "Authorization: [hidden]"],
  ["/users?email=ada%40example.com&page=2", "/users?email=[hidden]&page=2"],
  ["Incorrect key sk-proj-abcdef1234567890", "Incorrect key [hidden]"],
  ["access_key=zzz Pwd=hunter2;", "access_key=[hidden] Pwd=[hidden];"],
  ["-----BEGIN RSA PRIVATE KEY-----\nabc\n-----END RSA PRIVATE KEY----- end", "[hidden] end"],
])("hides secrets in %j", (text, hidden) => {
  expect(hideSecrets(text)).toBe(hidden);
  expect(hideSecrets(hidden)).toBe(hidden);
});

it("stays fast with a long text", () => {
  const started = performance.now();
  for (const part of ["a", "token", "eyJ-", 'password="', "://", "basic ", "\\"]) {
    hideSecrets(part.repeat(200_000 / part.length));
  }

  expect(performance.now() - started).toBeLessThan(500);
});

it("keeps text without secrets", () => {
  const text = "SELECT id FROM orders WHERE total > 5 AND author = $1";
  expect(hideSecrets(text)).toBe(text);
});

it("hides attributes with a secret name, also nested ones", () => {
  const span = hideSpanSecrets({
    traceId: "a".repeat(32),
    spanId: "b".repeat(16),
    parentSpanId: null,
    service: "web",
    name: "chat",
    kind: 1,
    startTimeUnixNano: "1",
    endTimeUnixNano: "2",
    statusCode: 0,
    statusMessage: "",
    scopeName: "",
    scopeVersion: "",
    events: [],
    links: [],
    resourceAttributes: [],
    attributes: [
      {
        key: "http.request.header.cookie",
        value: { arrayValue: { values: [{ stringValue: "id=1" }] } },
      },
      {
        key: "body",
        value: { kvlistValue: { values: [{ key: "apiKey", value: { intValue: "1" } }] } },
      },
      { key: "gen_ai.usage.input_tokens", value: { intValue: "120" } },
    ],
  });

  expect(span.attributes).toEqual([
    { key: "http.request.header.cookie", value: { stringValue: "[hidden]" } },
    {
      key: "body",
      value: { kvlistValue: { values: [{ key: "apiKey", value: { stringValue: "[hidden]" } }] } },
    },
    { key: "gen_ai.usage.input_tokens", value: { intValue: "120" } },
  ]);
});
