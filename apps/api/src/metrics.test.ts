import { setTimeout } from "node:timers/promises";
import { hc } from "hono/client";
import type { InferRequestType } from "hono/client";
import { beforeEach, describe, expect, it } from "vitest";
import type { AppType } from "./app.ts";
import { openDatabase } from "./db.ts";
import { DEFAULT_PROJECT_ID } from "./constants.ts";
import { deleteOldPoints } from "./metric-store.ts";
import { createMetricSdk } from "./test/otel.ts";
import { startServer } from "./test/server.ts";

type MetricQuery = InferRequestType<typeof api.metrics.data.$get>["query"];

const SECOND = 1_000_000_000;

let db: ReturnType<typeof openDatabase>;
let url: string;
let api: ReturnType<typeof hc<AppType>>["api"];

beforeEach(async () => {
  db = openDatabase(":memory:");
  const { origin, close } = await startServer(db);
  url = `${origin}/v1/metrics`;
  api = hc<AppType>(origin).api;
  return () => {
    close();
    db.close();
  };
});

async function readTotals(query: Partial<MetricQuery> = {}) {
  const metric = await readMetric({ name: "connections", ...query });
  return metric?.groups[0]?.points.map(({ value }) => value);
}

async function listMetrics() {
  return (await (await api.metrics.$get()).json()).metrics;
}

async function readMetric(query: MetricQuery) {
  const res = await api.metrics.data.$get({ query });
  if (!res.ok) throw new Error(`API responded with ${res.status}`);
  return (await res.json()).metric;
}

function send(metric: object) {
  return fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ resourceMetrics: [{ scopeMetrics: [{ metrics: [metric] }] }] }),
  });
}

function point(second: number, fields: object) {
  return {
    startTimeUnixNano: String(1000 * SECOND),
    timeUnixNano: String(Math.round(second * SECOND)),
    ...fields,
  };
}

function route(stringValue: string) {
  return { attributes: [{ key: "route", value: { stringValue } }] };
}

describe.each(["json", "protobuf"] as const)(
  "metrics sent by the OpenTelemetry SDK as %s",
  (format) => {
    it("lists and reads them", async () => {
      const { meter, send: sendAll } = createMetricSdk(format, url);
      meter.createCounter("orders", { unit: "{order}", description: "Orders placed" }).add(3);
      meter.createHistogram("request.duration", { unit: "ms" }).record(20);
      meter.createGauge("queue.size").record(7);
      await setTimeout(5);
      await sendAll();

      expect(await listMetrics()).toEqual([
        {
          name: "orders",
          kind: "counter",
          unit: "{order}",
          description: "Orders placed",
          series: 1,
        },
        { name: "queue.size", kind: "gauge", unit: "", description: "", series: 1 },
        { name: "request.duration", kind: "histogram", unit: "ms", description: "", series: 1 },
      ]);
      expect((await readMetric({ name: "queue.size" }))?.groups).toMatchObject([
        { points: [{ value: 7 }] },
      ]);
      expect((await readMetric({ name: "request.duration" }))?.groups).toMatchObject([
        { points: expect.arrayContaining([expect.objectContaining({ average: 20 })]) },
      ]);
    });
  },
);

it("shows a counter as a rate and splits it by an attribute", async () => {
  await send({
    name: "requests",
    sum: {
      isMonotonic: true,
      aggregationTemporality: 2,
      dataPoints: [
        point(1010, { asInt: 10, ...route("/a") }),
        point(1020, { asInt: 40, ...route("/a") }),
        point(1010, { asInt: 10, ...route("/b") }),
        point(1020, { asInt: 20, ...route("/b") }),
      ],
    },
  });

  const all = await readMetric({ name: "requests" });
  expect(all).toMatchObject({ step: 10_000, isRate: true, keys: ["service.name", "route"] });
  expect(all?.groups[0]?.points.map(({ value }) => value)).toEqual([2, 4]);

  const split = await readMetric({ name: "requests", groupBy: "route" });
  expect(split?.groups.map(({ name, points }) => [name, points.at(-1)?.value])).toEqual([
    ["/a", 3],
    ["/b", 1],
  ]);
});

it("spreads the work of a short process over the whole step", async () => {
  const dataPoints = [point(1000.001, { asInt: 5 })];
  await send({
    name: "jobs",
    sum: { isMonotonic: true, aggregationTemporality: 2, dataPoints },
  });

  expect((await readMetric({ name: "jobs" }))?.groups[0]?.points).toMatchObject([{ value: 5 }]);
});

it("adds up current totals of every series", async () => {
  await send({
    name: "connections",
    sum: {
      aggregationTemporality: 2,
      dataPoints: [
        point(1010, { asInt: 5, attributes: [{ key: "pool", value: { stringValue: "a" } }] }),
        point(1010, { asInt: 2, attributes: [{ key: "pool", value: { stringValue: "b" } }] }),
      ],
    },
  });

  expect((await readMetric({ name: "connections" }))?.groups[0]?.points).toMatchObject([
    { value: 7 },
  ]);
});

it("reads percentiles and exemplars from a histogram", async () => {
  const exemplar = {
    timeUnixNano: String(1009 * SECOND),
    asDouble: 18,
    traceId: "a".repeat(32),
    spanId: "b".repeat(16),
  };
  await send({
    name: "duration",
    histogram: {
      aggregationTemporality: 2,
      dataPoints: [
        point(1010, {
          count: 100,
          sum: 1200,
          bucketCounts: [50, 50, 0],
          explicitBounds: [10, 20],
          exemplars: [exemplar],
        }),
      ],
    },
  });

  const metric = await readMetric({ name: "duration" });

  expect(metric?.groups[0]?.points.at(0)).toMatchObject({
    value: 10,
    average: 12,
    p50: 10,
    p95: 19,
    p99: 19.8,
  });
  expect(metric?.exemplars).toEqual([
    { time: 1_009_000, value: 18, traceId: "a".repeat(32), spanId: "b".repeat(16) },
  ]);
});

it("adds up the changes of a value that also goes down", async () => {
  await send({
    name: "connections",
    sum: {
      isMonotonic: false,
      aggregationTemporality: 1,
      dataPoints: [5, 2, -3].map((asDouble, i) => point(1010 + i, { asDouble })),
    },
  });

  expect(await readTotals()).toEqual([5, 7, 4]);
  expect((await readTotals({ from: "1012000", to: "1013000" }))?.at(-1)).toBe(4);
});

it("counts zeros of an exponential histogram as zeros", async () => {
  await send({
    name: "duration",
    exponentialHistogram: {
      aggregationTemporality: 2,
      dataPoints: [
        point(1010, {
          count: 100,
          sum: 40_000,
          scale: 0,
          zeroCount: 60,
          positive: { offset: 9, bucketCounts: [40] },
        }),
      ],
    },
  });

  expect((await readMetric({ name: "duration" }))?.groups[0]?.points.at(0)).toMatchObject({
    p50: 0,
  });
});

it("reads percentiles from an exponential histogram", async () => {
  await send({
    name: "duration",
    exponentialHistogram: {
      aggregationTemporality: 2,
      dataPoints: [
        point(1010, { count: 4, sum: 12, scale: 0, positive: { offset: 1, bucketCounts: [4] } }),
      ],
    },
  });

  expect((await readMetric({ name: "duration" }))?.groups[0]?.points.at(0)).toMatchObject({
    p50: 3,
  });
});

function counter(name: string, dataPoints: object[], aggregationTemporality = 2) {
  return { name, sum: { isMonotonic: true, aggregationTemporality, dataPoints } };
}

function pool(stringValue: string, asInt: number) {
  return { asInt, attributes: [{ key: "pool", value: { stringValue } }] };
}

function withExemplars(name: string, start: number) {
  return point(2000, {
    asInt: 1,
    ...route(name),
    exemplars: Array.from({ length: 400 }, (_, i) => ({
      timeUnixNano: String((start + i) * SECOND),
      asInt: 1,
      traceId: "a".repeat(32),
      spanId: "b".repeat(16),
    })),
  });
}

function every(seconds: number, count: number, valueAt: (second: number) => number) {
  return Array.from({ length: count }, (_, i) => {
    const second = 1000 + (i + 1) * seconds;
    return point(second, { asInt: valueAt(second) });
  });
}

async function values(query: MetricQuery) {
  const metric = await readMetric(query);
  return metric?.groups[0]?.points.map(({ value }) => Number(value?.toFixed(3)));
}

it("keeps metrics of two instrumentation scopes apart", async () => {
  const { meter, provider, send: sendAll } = createMetricSdk("json", url);
  meter.createCounter("requests").add(1000);
  provider.getMeter("db").createCounter("requests").add(10);
  await sendAll();

  expect(await listMetrics()).toMatchObject([{ name: "requests", series: 2 }]);
});

it("shows a steady counter as a steady rate, however it is zoomed", async () => {
  await send(
    counter(
      "steady",
      every(60, 120, (second) => second - 1000),
    ),
  );
  const inside = { from: String(1_630_000), to: String(1_930_000) };

  expect(new Set(await values({ name: "steady" }))).toEqual(new Set([1]));
  expect(new Set(await values({ name: "steady", ...inside }))).toEqual(new Set([1]));

  await send(
    counter(
      "often",
      every(10, 725, (second) => second - 1000),
    ),
  );
  expect(new Set(await values({ name: "often" }))).toEqual(new Set([1]));
});

it("doesn't take a total with an unknown start for an increase", async () => {
  const dataPoints = [0, 10, 20].map((second) => point(1000 + second, { asInt: 1e6 + second }));
  await send(counter("requests", dataPoints));

  expect(new Set(await values({ name: "requests" }))).toEqual(new Set([1]));
});

it("adds up series that are sent at different intervals", async () => {
  await send({
    name: "connections",
    sum: {
      aggregationTemporality: 2,
      dataPoints: [
        ...Array.from({ length: 31 }, (_, i) => point(1000 + i * 10, pool("often", 5))),
        ...Array.from({ length: 6 }, (_, i) => point(1000 + i * 60, pool("rarely", 100))),
      ],
    },
  });

  expect(new Set(await values({ name: "connections" }))).toEqual(new Set([105]));
});

it("reads a metric whose sender switched from changes to totals", async () => {
  await send(counter("jobs", [point(1010, { asInt: 50 })], 1));
  const totals = [1040, 1050, 1060].map((second) => ({
    ...point(second, { asInt: 100 }),
    startTimeUnixNano: String(1030 * SECOND),
  }));
  await send(counter("jobs", totals));

  const points = (await readMetric({ name: "jobs" }))?.groups[0]?.points ?? [];
  const at = (second: number) => points.find(({ time }) => time === second * 1000)?.value;
  expect([at(1000), at(1030), at(1040), at(1050)]).toEqual([5, 10, 0, 0]);
});

it("doesn't mix metrics of different kinds under one name", async () => {
  await send({ name: "queue", gauge: { dataPoints: [point(1010, { asInt: 5 })] } });
  await send({
    name: "queue",
    histogram: { aggregationTemporality: 2, dataPoints: [point(1010, { count: 10, sum: 5000 })] },
  });

  expect(await listMetrics()).toMatchObject([{ kind: "gauge" }, { kind: "histogram" }]);
  expect(await values({ name: "queue", kind: "gauge" })).toEqual([5]);
  expect(
    (await readMetric({ name: "queue", kind: "histogram" }))?.groups[0]?.points[0],
  ).toMatchObject({ average: 500 });
});

it("rejects only the points with numbers that don't fit", async () => {
  const tooLarge = String(2n ** 64n - 1n);
  const res = await send({
    name: "duration",
    histogram: {
      aggregationTemporality: 2,
      dataPoints: [
        point(1010, { count: 1, sum: 1 }),
        point(1020, { count: tooLarge, sum: 1 }),
        { ...point(1030, { count: 1, sum: 1 }), startTimeUnixNano: tooLarge },
      ],
    },
  });

  expect(res.status).toBe(200);
  expect(await res.json()).toMatchObject({ partialSuccess: { rejectedDataPoints: "2" } });
  expect(await listMetrics()).toMatchObject([{ name: "duration" }]);
});

it("keeps the newest exemplars of all series", async () => {
  await send({
    name: "size",
    gauge: { dataPoints: [withExemplars("/busy", 1500), withExemplars("/quiet", 1100)] },
  });

  const times = (await readMetric({ name: "size", from: "1000000" }))?.exemplars.map(
    ({ time }) => time,
  );
  expect([times?.length, times?.at(0), times?.at(-1)]).toEqual([300, 1_600_000, 1_899_000]);
});

it("shows no average when a histogram was sent without a sum", async () => {
  await send({
    name: "duration",
    histogram: { aggregationTemporality: 2, dataPoints: [point(1010, { count: 10 })] },
  });

  expect((await readMetric({ name: "duration" }))?.groups[0]?.points[0]?.average).toBeNull();
});

it("reads only the requested time range", async () => {
  await send({
    name: "temperature",
    gauge: { dataPoints: [1010, 1100, 1200].map((time) => point(time, { asDouble: time })) },
  });

  const metric = await readMetric({ name: "temperature", from: "1090000", to: "1110000" });

  expect(metric?.groups[0]?.points).toMatchObject([{ value: 1100 }]);
});

it("skips points without a value and rejects impossible times", async () => {
  await send({ name: "empty", gauge: { dataPoints: [point(1010, { flags: 1 })] } });
  expect(await listMetrics()).toEqual([]);

  const res = await send({ name: "bad", gauge: { dataPoints: [{ asInt: 1 }] } });
  expect(res.status).toBe(400);
});

it("deletes the oldest points when there are too many", async () => {
  await send({ name: "old", gauge: { dataPoints: [point(1010, { asInt: 1 })] } });
  await send({ name: "new", gauge: { dataPoints: [point(1020, { asInt: 1 })] } });

  deleteOldPoints(db, DEFAULT_PROJECT_ID, 1);

  expect((await listMetrics()).map(({ name }) => name)).toEqual(["new"]);
});

it("clears metrics together with everything else", async () => {
  await send({ name: "metric", gauge: { dataPoints: [point(1010, { asInt: 1 })] } });

  await api.data.$delete();

  expect(await listMetrics()).toEqual([]);
  expect(db.prepare("SELECT count(*) AS points FROM metric_points").get()).toEqual({ points: 0n });
});
