import { expect, test } from "vitest";
import { testSpan } from "../test/spans.ts";
import { attributeQuery, errorLabel, formatAttribute, wordTerm } from "./attributes.ts";

test("formats every kind of attribute value", () => {
  expect(formatAttribute({ stringValue: "text" })).toBe("text");
  expect(formatAttribute({ intValue: "9007199254740993" })).toBe("9007199254740993");
  expect(formatAttribute({ boolValue: false })).toBe("false");
  expect(formatAttribute({ arrayValue: { values: [{ intValue: "1" }, { intValue: "2" }] } })).toBe(
    "[1, 2]",
  );
  expect(
    formatAttribute({ kvlistValue: { values: [{ key: "a", value: { doubleValue: 0.5 } }] } }),
  ).toBe("{a: 0.5}");
  expect(formatAttribute(undefined)).toBe("");
});

test("writes a search for an attribute", () => {
  expect(attributeQuery({ key: "status", value: { intValue: "500" } })).toBe("status=500");
  expect(attributeQuery({ key: "user", value: { stringValue: "Jan Nowak" } })).toBe(
    'user="Jan Nowak"',
  );
  expect(attributeQuery({ key: "quote", value: { stringValue: 'say "hi"' } })).toBe(
    String.raw`quote="say \"hi\""`,
  );
  expect(attributeQuery({ key: "long", value: { stringValue: "a".repeat(2000) } })).toBeNull();
  expect(attributeQuery({ key: "list", value: { arrayValue: { values: [] } } })).toBeNull();
});

test("writes a search for a name", () => {
  expect(wordTerm("checkout")).toBe("checkout");
  expect(wordTerm("SELECT users WHERE id=$1")).toBe('"SELECT users WHERE id=$1"');
  expect(wordTerm("a".repeat(2000))).toBeNull();
});

test("names the reason a span failed", () => {
  const failed = { statusCode: 2 };
  const exception = {
    name: "exception",
    attributes: [{ key: "exception.type", value: { stringValue: "TimeoutError" } }],
  };
  const status = { key: "http.response.status_code", value: { intValue: "504" } };

  expect(errorLabel(testSpan("span", null, 0, 1))).toBeNull();
  expect(errorLabel(testSpan("span", null, 0, 1, failed))).toBe("error");
  expect(errorLabel(testSpan("span", null, 0, 1, { ...failed, attributes: [status] }))).toBe("504");
  expect(errorLabel(testSpan("span", null, 0, 1, { ...failed, events: [exception] }))).toBe(
    "TimeoutError",
  );
});
