import { expect, test } from "vitest";
import { testSpan } from "../test/spans.ts";
import { traceToHtml } from "./trace-html.tsx";

test("writes text from spans as text", () => {
  const name = "<script>alert(1)</script>";
  const html = traceToHtml(name, {
    spans: [
      testSpan("root", null, 0, 10, {
        name,
        attributes: [{ key: "query", value: { stringValue: "a < b" } }],
      }),
    ],
    logs: [],
  });

  expect(html).not.toContain("<script");
  expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
  expect(html).toContain("a &lt; b");
});
