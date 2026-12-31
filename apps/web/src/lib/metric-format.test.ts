import { expect, test } from "vitest";
import { formatMetric } from "./metric-format.ts";

test("writes values with their unit", () => {
  expect(formatMetric(0.25, "s")).toBe("250 ms");
  expect(formatMetric(1536, "By")).toBe("1.5 KB");
  expect(formatMetric(0, "By")).toBe("0 B");
  expect(formatMetric(12_345, "{request}")).toBe("12.3K request");
  expect(formatMetric(0.42, "1")).toBe("0.42");
  expect(formatMetric(42, "%")).toBe("42%");
});

test("writes rates per second", () => {
  expect(formatMetric(2.5, "{order}", true)).toBe("2.5 order/s");
  expect(formatMetric(3, "", true)).toBe("3/s");
});
