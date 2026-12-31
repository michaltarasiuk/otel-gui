import { expect, test } from "vitest";
import { durationScale, placePoints, selectionOf } from "./duration-chart.ts";

function trace(startMs: number, durationMs: number) {
  return {
    traceId: `${startMs}`,
    service: "web",
    name: "GET /",
    startTimeUnixNano: `${startMs}000000`,
    durationNano: `${durationMs * 1_000_000}`,
    spanCount: 1,
    errorCount: 0,
  };
}

test("scales to whole powers of ten", () => {
  expect(durationScale([trace(0, 20), trace(1, 3000)])).toEqual([1, 4]);
  expect(durationScale([trace(0, 10)])).toEqual([1, 2]);
  expect(durationScale([])).toEqual([0, 3]);
});

test("places points and reads a selected box back", () => {
  const [point] = placePoints([trace(150, 100)], [100, 200], [1, 3]);

  expect(point).toMatchObject({ x: 0.5, y: 0.5 });
  expect(selectionOf({ left: 0.25, right: 0.75, top: 0, bottom: 0.5 }, [100, 200], [1, 3])).toEqual(
    { from: 125, to: 175, shortest: 100, longest: 1000 },
  );
});

test("reaches traces that took no time at all", () => {
  const box = { left: 0, right: 1, top: 0.5, bottom: 1 };

  expect(selectionOf(box, [100, 200], [-3, 3])).toMatchObject({ shortest: 0, longest: 1 });
});
