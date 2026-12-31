import { parseArgs } from "node:util";
import { ROOT_CONTEXT, SpanKind, SpanStatusCode, trace } from "@opentelemetry/api";
import type { Attributes, Context } from "@opentelemetry/api";
import { SeverityNumber } from "@opentelemetry/api-logs";
import type { LogRecord } from "@opentelemetry/api-logs";
import { OTLPLogExporter } from "@opentelemetry/exporter-logs-otlp-proto";
import { OTLPTraceExporter } from "@opentelemetry/exporter-trace-otlp-proto";
import { resourceFromAttributes } from "@opentelemetry/resources";
import {
  InMemoryLogRecordExporter,
  LoggerProvider,
  SimpleLogRecordProcessor,
} from "@opentelemetry/sdk-logs";
import {
  InMemorySpanExporter,
  SimpleSpanProcessor,
  TracerProvider,
} from "@opentelemetry/sdk-trace";
import { LOOPBACK_HOST, PROJECT_HEADER } from "./constants.ts";
import { env } from "./env.ts";
import { ASSISTANT } from "./seed-assistant.ts";
import { createSeedMetrics } from "./seed-metrics.ts";

const { CLIENT, SERVER, PRODUCER, CONSUMER } = SpanKind;
const receiverUrl = `http://${LOOPBACK_HOST}:${env.PORT}/v1`;
const { values: options } = parseArgs({ options: { project: { type: "string" } } });
const headers: Record<string, string> =
  options.project === undefined ? {} : { [PROJECT_HEADER]: options.project };
const SLOW_QUERY_MS = 40;
const RELEASED_SECONDS_AGO = 16;
const QUERY_KEYS: Partial<Record<string, string>> = {
  cart_items: "cart_id",
  carts: "user_id",
  order_items: "order_id",
  orders: "customer_id",
  prices: "supplier_id",
};

export interface SeedSpan {
  name: string;
  service: string;
  start: number;
  end: number;
  kind?: SpanKind;
  scope?: string;
  attributes?: Attributes;
  error?: string;
  exception?: Error;
  children?: SeedSpan[];
}

type Call = [name: string, service: string, count?: number];

const finished = new InMemorySpanExporter();
const providers = new Map<string, TracerProvider>();
const writtenLogs = new InMemoryLogRecordExporter();
const loggerProviders = new Map<string, LoggerProvider>();

function resourceOf(service: string, version: string) {
  return resourceFromAttributes({
    "service.name": service,
    "service.version": version,
    "deployment.environment.name": "local",
    "host.name": "dev-laptop",
    "process.runtime.name": "nodejs",
    "process.runtime.version": "26.15.1",
  });
}

function writeLog(service: string, version: string, log: LogRecord) {
  const key = `${service} ${version}`;
  const provider =
    loggerProviders.get(key) ??
    new LoggerProvider({
      resource: resourceOf(service, version),
      processors: [new SimpleLogRecordProcessor({ exporter: writtenLogs })],
    });
  loggerProviders.set(key, provider);
  provider.getLogger("shop").emit({
    severityText: SeverityNumber[log.severityNumber ?? SeverityNumber.INFO],
    ...log,
  });
}

function writeSpanLogs(
  { name, service, start, end, error, exception }: SeedSpan,
  traceStart: number,
  version: string,
  context: Context,
) {
  const [operation = "", target = ""] = name.split(" ");
  const duration = end - start;
  const log = { timestamp: new Date(traceStart + end), context };
  if (exception) {
    writeLog(service, version, {
      ...log,
      severityNumber: SeverityNumber.ERROR,
      body: `Charge failed: ${exception.message}`,
      attributes: { "exception.type": exception.name, "charge.amount": 12900 },
    });
  } else if (error) {
    writeLog(service, version, {
      ...log,
      severityNumber: SeverityNumber.ERROR,
      body: `${name}: ${error}`,
    });
  } else if (operation === "SELECT" && duration > SLOW_QUERY_MS) {
    writeLog(service, version, {
      ...log,
      severityNumber: SeverityNumber.WARN,
      body: `Slow query on ${target}`,
      attributes: { "db.collection.name": target, duration_ms: Math.round(duration) },
    });
  } else if (operation === "redis") {
    writeLog(service, version, {
      ...log,
      severityNumber: SeverityNumber.DEBUG,
      body: `redis ${target} ok`,
    });
  } else if (name === "smtp.send") {
    writeLog(service, version, {
      ...log,
      severityNumber: SeverityNumber.INFO,
      body: "Order confirmation sent",
    });
  } else if (target.startsWith("/")) {
    const status = error === undefined ? 200 : 504;
    writeLog(service, version, {
      ...log,
      severityNumber: error === undefined ? SeverityNumber.INFO : SeverityNumber.WARN,
      body: `${name} ${status} in ${Math.round(duration)} ms`,
      attributes: { "http.route": target, "http.response.status_code": status },
    });
  }
}

function tracerOf(service: string, version: string, scope: string) {
  const key = `${service} ${version}`;
  const provider =
    providers.get(key) ??
    new TracerProvider({
      resource: resourceOf(service, version),
      spanProcessors: [new SimpleSpanProcessor({ exporter: finished })],
    });
  providers.set(key, provider);
  return provider.getTracer(scope);
}

function record(
  seed: SeedSpan,
  traceStart: number,
  version: string,
  parent: Context = ROOT_CONTEXT,
) {
  const [operation = "", target = ""] = seed.name.split(" ");
  const known = knownCall(operation, target);
  const span = tracerOf(seed.service, version, seed.scope ?? known.scope).startSpan(
    seed.name,
    {
      startTime: traceStart + seed.start,
      kind: seed.kind ?? known.kind,
      attributes: { ...known.attributes, ...seed.attributes },
    },
    parent,
  );
  for (const child of seed.children ?? []) {
    record(child, traceStart, version, trace.setSpan(ROOT_CONTEXT, span));
  }
  if (seed.exception) span.recordException(seed.exception, traceStart + seed.end);
  if (seed.error !== undefined) {
    span.setStatus({ code: SpanStatusCode.ERROR, message: seed.error });
  }
  span.end(traceStart + seed.end);
  writeSpanLogs(seed, traceStart, version, trace.setSpan(ROOT_CONTEXT, span));
}

function knownCall(operation: string, target: string) {
  if (["SELECT", "INSERT", "UPDATE", "DELETE"].includes(operation)) {
    return {
      kind: CLIENT,
      scope: "@opentelemetry/instrumentation-pg",
      attributes: {
        "db.system.name": "postgresql",
        "db.operation.name": operation,
        "db.collection.name": target,
        "db.query.text": queryText(operation, target),
      },
    };
  } else if (operation === "redis") {
    return {
      kind: CLIENT,
      scope: "@opentelemetry/instrumentation-redis",
      attributes: { "db.system.name": "redis", "db.operation.name": target },
    };
  } else if (["GET", "POST"].includes(operation) && target) {
    return {
      kind: SERVER,
      scope: "@opentelemetry/instrumentation-http",
      attributes: { "http.request.method": operation, "http.route": target },
    };
  } else {
    return { kind: SpanKind.INTERNAL, scope: "shop", attributes: {} };
  }
}

function queryText(operation: string, table: string) {
  const key = QUERY_KEYS[table] ?? "id";
  switch (operation) {
    case "SELECT":
      return `SELECT * FROM ${table} WHERE ${key} = $1`;
    case "INSERT":
      return `INSERT INTO ${table} (${key}, created_at) VALUES ($1, $2) RETURNING id`;
    case "UPDATE":
      return `UPDATE ${table} SET updated_at = now() WHERE ${key} = $1`;
    default:
      return `DELETE FROM ${table} WHERE ${key} = $1`;
  }
}

function gatewayTimeout() {
  const error = new Error("The operation was aborted due to timeout");
  error.name = "TimeoutError";
  const frames = [
    "capture (src/gateway.ts:48:17)",
    "charge (src/charges.ts:21:22)",
    "async handler (src/server.ts:64:5)",
    "async dispatch (node_modules/hono/dist/compose.js:22:17)",
    "async withTransaction (src/db.ts:33:12)",
    "async tracing (src/middleware/tracing.ts:18:5)",
    "async dispatch (node_modules/hono/dist/compose.js:22:17)",
    "async authenticate (src/middleware/auth.ts:27:3)",
    "async dispatch (node_modules/hono/dist/compose.js:22:17)",
    "async requestId (src/middleware/request-id.ts:9:3)",
    "async Hono.dispatch (node_modules/hono/dist/hono-base.js:188:25)",
    "async responseViaResponseObject (node_modules/@hono/node-server/dist/index.js:148:22)",
  ];
  error.stack = [`${error.name}: ${error.message}`, ...frames].join("\n    at ");
  return error;
}

const FAILED_504 = { "http.response.status_code": 504, "error.type": "504" };

const CHECKOUT: SeedSpan = {
  name: "GET /checkout",
  service: "web",
  start: 0,
  end: 918.4,
  children: [
    {
      name: "session.verify",
      service: "web",
      start: 1.2,
      end: 14.6,
      children: [{ name: "redis GET", service: "web", start: 2.1, end: 3.94 }],
    },
    {
      name: "POST",
      service: "web",
      kind: CLIENT,
      scope: "@opentelemetry/instrumentation-undici",
      start: 16,
      end: 892.7,
      children: [
        {
          name: "POST /v1/orders",
          service: "checkout",
          start: 18.9,
          end: 889.1,
          children: [
            { name: "pg.connect", service: "checkout", start: 20.4, end: 31.2 },
            { name: "SELECT carts", service: "checkout", start: 31.9, end: 58.3 },
            { name: "SELECT cart_items", service: "checkout", start: 59, end: 112.6 },
            {
              name: "catalog.Prices/List",
              service: "checkout",
              kind: CLIENT,
              scope: "@opentelemetry/instrumentation-grpc",
              start: 114.1,
              end: 372.5,
              children: [
                {
                  name: "catalog.Prices/List",
                  service: "catalog",
                  kind: SERVER,
                  scope: "@opentelemetry/instrumentation-grpc",
                  start: 117.6,
                  end: 369.8,
                  children: [
                    { name: "redis MGET", service: "catalog", start: 118.9, end: 121.72 },
                    ...Array.from({ length: 24 }, (_, index) => ({
                      name: "SELECT products",
                      service: "catalog",
                      start: 123.4 + index * 8.95,
                      end: 123.4 + (index + 1) * 8.95,
                    })),
                    { name: "pricing.apply", service: "catalog", start: 339, end: 368.4 },
                  ],
                },
              ],
            },
            { name: "tax.estimate", service: "checkout", start: 115.2, end: 203.4 },
            {
              name: "POST",
              service: "checkout",
              kind: CLIENT,
              scope: "@opentelemetry/instrumentation-undici",
              start: 374.8,
              end: 861.2,
              attributes: FAILED_504,
              error: "",
              children: [
                {
                  name: "POST /charges",
                  service: "payments",
                  start: 378.2,
                  end: 858.6,
                  attributes: FAILED_504,
                  error: "",
                  children: [
                    { name: "SELECT customers", service: "payments", start: 380.1, end: 396.7 },
                    { name: "fraud.score", service: "payments", start: 398, end: 521.9 },
                    {
                      name: "POST",
                      service: "payments",
                      kind: CLIENT,
                      scope: "@opentelemetry/instrumentation-undici",
                      start: 523.5,
                      end: 825.1,
                      attributes: {
                        "http.request.method": "POST",
                        "url.full": "https://api.gateway.example/v1/charges",
                        "server.address": "api.gateway.example",
                        "server.port": 443,
                        "network.peer.address": "203.0.113.24",
                        "network.protocol.version": "1.1",
                        "http.request.resend_count": 0,
                        "error.type": "TimeoutError",
                        "charge.currency": "EUR",
                        "charge.amount": 12900,
                      },
                      error: "The operation was aborted due to timeout",
                      exception: gatewayTimeout(),
                    },
                    { name: "UPDATE charges", service: "payments", start: 827.3, end: 855.9 },
                  ],
                },
              ],
            },
            { name: "INSERT orders", service: "checkout", start: 863, end: 881.4 },
            {
              name: "orders publish",
              service: "checkout",
              kind: PRODUCER,
              start: 882.2,
              end: 886.9,
              children: [
                {
                  name: "orders process",
                  service: "email",
                  kind: CONSUMER,
                  start: 893.8,
                  end: 917.2,
                },
              ],
            },
          ],
        },
      ],
    },
    { name: "render", service: "web", start: 894.1, end: 917.3 },
  ],
};

function simpleTrace(name: string, service: string, duration: number, calls: Call[], failed = 0) {
  const all = calls.flatMap(([call, callee, count = 1]) =>
    Array.from({ length: count }, () => ({ name: call, service: callee })),
  );
  const slot = (duration * 0.96) / all.length;
  const children = all.map((call, index): SeedSpan => {
    const start = duration * 0.02 + index * slot;
    return {
      ...call,
      start,
      end: start + slot * 0.92,
      ...(index >= all.length - failed && {
        attributes: { "error.type": "ECONNRESET" },
        error: "read ECONNRESET",
      }),
    };
  });
  return { name, service, start: 0, end: duration, children } satisfies SeedSpan;
}

const SESSION: Call = ["session.verify", "web"];
const RENDER: Call = ["render", "web"];
const CART: Call[] = [
  SESSION,
  ["redis GET", "web"],
  ["GET /v1/cart", "checkout"],
  ["SELECT carts", "checkout"],
  ["SELECT cart_items", "checkout"],
  ["SELECT products", "catalog", 2],
  RENDER,
];
const PRODUCTS: Call[] = [SESSION, ["redis GET", "web"], ["SELECT products", "catalog"], RENDER];
const PRODUCT: Call[] = [SESSION, ["SELECT products", "catalog"], RENDER];
const EMAIL: Call[] = [
  ["SELECT orders", "email"],
  ["template.render", "email"],
  ["SELECT order_items", "email", 6],
  ["smtp.connect", "email"],
  ["smtp.send", "email"],
  ["UPDATE deliveries", "email"],
];

const TRACES: [secondsAgo: number, trace: SeedSpan][] = [
  [1, CHECKOUT],
  [4.391, simpleTrace("GET /cart", "web", 186, CART)],
  [6.2, ASSISTANT],
  [
    11.763,
    simpleTrace("POST /login", "web", 241, [
      ["redis GET", "web"],
      ["SELECT users", "web"],
      ["password.verify", "web"],
      ["INSERT sessions", "web"],
      ["redis SET", "web"],
    ]),
  ],
  [12.516, simpleTrace("orders process", "email", 1380, EMAIL)],
  [14.104, simpleTrace("GET /products", "web", 94.2, PRODUCTS)],
  [14.647, simpleTrace("GET /products/:id", "web", 61, PRODUCT)],
  [
    17.418,
    simpleTrace(
      "prices.refresh",
      "catalog",
      4720,
      [
        ["SELECT suppliers", "catalog"],
        ["UPDATE prices", "catalog", 144],
        ["redis DEL", "catalog"],
        ["supplier.fetch", "catalog"],
      ],
      1,
    ),
  ],
  [17.46, simpleTrace("GET /healthz", "checkout", 0.84, [])],
  [
    18.298,
    simpleTrace("POST /cart/items", "web", 133, [
      SESSION,
      ["POST /v1/cart/items", "checkout"],
      ["SELECT carts", "checkout"],
      ["SELECT products", "catalog"],
      ["INSERT cart_items", "checkout"],
      ["redis DEL", "checkout"],
      RENDER,
    ]),
  ],
  [
    18.952,
    simpleTrace("GET /orders", "web", 312, [
      SESSION,
      ["SELECT orders", "checkout"],
      ["SELECT order_items", "checkout", 18],
      RENDER,
    ]),
  ],
  [
    20.336,
    simpleTrace(
      "charge.retry",
      "payments",
      2050,
      [
        ["SELECT charges", "payments"],
        ["UPDATE charges", "payments", 6],
        ["gateway.capture", "payments", 3],
      ],
      3,
    ),
  ],
  [20.461, simpleTrace("GET /login", "web", 48.3, [["redis GET", "web"], RENDER])],
  [21.017, simpleTrace("GET /products", "web", 102, PRODUCTS)],
  [21.458, simpleTrace("GET /healthz", "payments", 0.612, [])],
  [
    22.041,
    simpleTrace("POST /v1/orders", "checkout", 402, [
      ["SELECT carts", "checkout"],
      ["SELECT products", "catalog", 26],
      ["INSERT orders", "checkout"],
      ["fraud.score", "payments"],
      ["INSERT charges", "payments"],
    ]),
  ],
  [22.573, simpleTrace("GET /cart", "web", 171, CART)],
  [23.418, simpleTrace("session.cleanup", "web", 18.6, [["DELETE sessions", "web"]])],
  [24.298, simpleTrace("GET /products", "web", 88.7, PRODUCTS)],
  [
    24.685,
    simpleTrace("POST /webhooks/gateway", "payments", 57.4, [
      ["signature.verify", "payments"],
      ["SELECT charges", "payments"],
      ["UPDATE charges", "payments"],
      ["INSERT events", "payments"],
      ["redis DEL", "payments"],
      ["orders publish", "payments"],
    ]),
  ],
  [26.209, simpleTrace("GET /products/:id", "web", 1120, PRODUCT, 1)],
  [28.4, simpleTrace("orders process", "email", 964, EMAIL)],
  [28.414, simpleTrace("GET /healthz", "checkout", 0.79, [])],
  [
    30.778,
    simpleTrace("GET /orders/:id", "web", 144, [
      SESSION,
      ["SELECT orders", "checkout"],
      ["SELECT order_items", "checkout", 10],
      RENDER,
    ]),
  ],
  [32.03, simpleTrace("GET /cart", "web", 169, CART)],
];

const now = Date.now();
for (const [secondsAgo, seed] of TRACES) {
  const version = secondsAgo > RELEASED_SECONDS_AGO ? "1.4.1" : "1.4.2";
  record(seed, now - secondsAgo * 1000, version);
}

const spans = [...finished.getFinishedSpans()];
await new Promise<void>((resolve, reject) => {
  new OTLPTraceExporter({ url: `${receiverUrl}/traces`, headers }).export(spans, ({ error }) =>
    error ? reject(error) : resolve(),
  );
});

const logs = [...writtenLogs.getFinishedLogRecords()];
await new Promise<void>((resolve, reject) => {
  new OTLPLogExporter({ url: `${receiverUrl}/logs`, headers }).export(logs, ({ error }) =>
    error ? reject(error) : resolve(),
  );
});
const response = await fetch(`${receiverUrl}/metrics`, {
  method: "POST",
  headers: { "content-type": "application/json", ...headers },
  body: JSON.stringify(createSeedMetrics(now, spans)),
});
if (!response.ok) throw new Error(`API responded with ${response.status}`);
console.log(
  `Sent ${TRACES.length} traces, ${spans.length} spans, ${logs.length} logs and half an hour of metrics to ${receiverUrl}`,
);
