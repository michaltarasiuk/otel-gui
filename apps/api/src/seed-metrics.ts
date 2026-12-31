import type { ReadableSpan } from "@opentelemetry/sdk-trace";

const CUMULATIVE = 2;
const INTERVAL_MS = 15_000;
const POINTS = 121;
const NANOS_PER_MILLI = 1_000_000n;
const MEGABYTE = 1024 ** 2;
const BOUNDS = [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5];
const ROUTES = [
  { route: "/checkout", perSecond: 1.2, seconds: 0.62 },
  { route: "/cart", perSecond: 3.4, seconds: 0.17 },
  { route: "/products", perSecond: 6.5, seconds: 0.09 },
  { route: "/products/:id", perSecond: 4.1, seconds: 0.06 },
  { route: "/orders", perSecond: 0.8, seconds: 0.29 },
];

export function createSeedMetrics(now: number, spans: ReadableSpan[]) {
  const start = now - POINTS * INTERVAL_MS;
  const times = Array.from({ length: POINTS }, (_, i) => start + (i + 1) * INTERVAL_MS);

  function point(i: number, attributes: Record<string, string>, values: object) {
    return {
      startTimeUnixNano: toNanos(start),
      timeUnixNano: toNanos(times[i]!),
      attributes: Object.entries(attributes).map(([key, stringValue]) => ({
        key,
        value: { stringValue },
      })),
      ...values,
    };
  }

  function totals(attributes: Record<string, string>, perSecond: number, size: number) {
    let total = 0;
    return times.map((_, i) => {
      total += Math.round((perSecond * wave(i, size) * INTERVAL_MS) / 1000);
      return point(i, attributes, { asInt: String(total) });
    });
  }

  const durations = ROUTES.flatMap(({ route, perSecond, seconds }, r) => {
    const counts = [...BOUNDS, Infinity].map(() => 0);
    let sum = 0;
    return times.map((time, i) => {
      const requests = Math.round((perSecond * wave(i, 0.4) * INTERVAL_MS) / 1000);
      for (let request = 0; request < requests; request++) {
        const spread = Math.exp(1.1 * Math.sin(request * 12.9898 + i * 78.233 + r));
        const duration = seconds * spread * wave(i + r * 9, 0.25, 55);
        sum += duration;
        counts[[...BOUNDS, Infinity].findIndex((bound) => duration <= bound)]! += 1;
      }
      const exemplars = spans
        .filter(({ name, startTime }) => {
          const started = startTime[0] * 1000 + startTime[1] / 1_000_000;
          return name === `GET ${route}` && started > time - INTERVAL_MS && started <= time;
        })
        .map((span) => ({
          timeUnixNano: String(
            BigInt(span.startTime[0]) * 1_000_000_000n + BigInt(span.startTime[1]),
          ),
          asDouble: span.duration[0] + span.duration[1] / 1_000_000_000,
          traceId: span.spanContext().traceId,
          spanId: span.spanContext().spanId,
        }));
      return point(
        i,
        { "http.route": route, "http.request.method": "GET" },
        {
          count: String(counts.reduce((a, b) => a + b, 0)),
          sum,
          bucketCounts: counts.map(String),
          explicitBounds: BOUNDS,
          exemplars,
        },
      );
    });
  });

  function memory(base: number, growth: number) {
    return {
      name: "process.memory.usage",
      unit: "By",
      description: "Memory the process uses",
      gauge: {
        dataPoints: times.map((_, i) =>
          point(i, {}, { asDouble: (base + ((i * growth) % 90) + 6 * wave(i, 1, 13)) * MEGABYTE }),
        ),
      },
    };
  }

  return {
    resourceMetrics: [
      {
        resource: resource("web"),
        scopeMetrics: [
          {
            metrics: [
              {
                name: "http.server.request.duration",
                unit: "s",
                description: "Duration of HTTP server requests",
                histogram: { aggregationTemporality: CUMULATIVE, dataPoints: durations },
              },
              memory(180, 1.4),
            ],
          },
        ],
      },
      {
        resource: resource("checkout"),
        scopeMetrics: [
          {
            metrics: [
              {
                name: "shop.orders",
                unit: "{order}",
                description: "Orders placed",
                sum: {
                  aggregationTemporality: CUMULATIVE,
                  isMonotonic: true,
                  dataPoints: [
                    ...totals({ "payment.method": "card" }, 0.9, 0.5),
                    ...totals({ "payment.method": "blik" }, 0.6, 0.3),
                    ...totals({ "payment.method": "transfer" }, 0.2, 0.2),
                  ],
                },
              },
              {
                name: "db.client.connection.count",
                unit: "{connection}",
                description: "Open connections to the database",
                sum: {
                  aggregationTemporality: CUMULATIVE,
                  dataPoints: ["used", "idle"].flatMap((state, s) =>
                    times.map((_, i) =>
                      point(
                        i,
                        { "db.client.connection.state": state },
                        { asInt: String(Math.round((s === 0 ? 6 : 4) * wave(i + s * 20, 0.6))) },
                      ),
                    ),
                  ),
                },
              },
              memory(140, 0.7),
            ],
          },
        ],
      },
      { resource: resource("payments"), scopeMetrics: [{ metrics: [memory(110, 0.4)] }] },
    ],
  };
}

function wave(i: number, size: number, period = 40) {
  return 1 + size * Math.sin((i / period) * 2 * Math.PI);
}

function resource(service: string) {
  return { attributes: [{ key: "service.name", value: { stringValue: service } }] };
}

function toNanos(milliseconds: number) {
  return String(BigInt(Math.round(milliseconds)) * NANOS_PER_MILLI);
}
