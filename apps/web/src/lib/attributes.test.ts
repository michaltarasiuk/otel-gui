import { expect, test } from "vitest";
import { testSpan } from "../test/spans.ts";
import { errorLabel, formatAttribute } from "./attributes.ts";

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
