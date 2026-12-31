import { expect, test } from "vitest";
import { linesOf } from "./metric-lines.ts";

const point = { time: 1, value: 2, average: 3, p50: 4, p95: 5, p99: null };

function metric(kind: "gauge" | "histogram", ...names: string[]) {
  return {
    name: "metric",
    kind,
    unit: "ms",
    description: "",
    isRate: false,
    from: 0,
    to: 10,
    step: 1,
    keys: [],
    groupCount: names.length,
    groups: names.map((name) => ({ name, points: [point] })),
    exemplars: [],
  };
}

test("draws a line for every percentile", () => {
  expect(linesOf(metric("histogram", ""), "percentiles", undefined)).toMatchObject([
    { name: "p50", points: [{ time: 1, value: 4 }] },
    { name: "p95", points: [{ time: 1, value: 5 }] },
    { name: "p99", points: [] },
  ]);
});

test("draws a line for every group", () => {
  const lines = linesOf(metric("histogram", "/a", ""), "percentiles", "route");

  expect(lines).toMatchObject([
    { name: "/a", points: [{ value: 5 }] },
    { name: "(none)", points: [{ value: 5 }] },
  ]);
  expect(lines[0]?.className).not.toBe(lines[1]?.className);
  expect(linesOf(metric("gauge", ""), "percentiles", undefined)).toMatchObject([
    { name: "metric", points: [{ value: 2 }] },
  ]);
});
