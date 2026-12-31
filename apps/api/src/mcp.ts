import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import type { Database } from "better-sqlite3";
import { Hono } from "hono";
import * as z from "zod";
import { summarizeCalls } from "./calls.ts";
import { PROJECT_HEADER } from "./constants.ts";
import { listQueries } from "./database-queries.ts";
import { getSpans, listTraces } from "./db.ts";
import { listErrors } from "./errors.ts";
import type { KeyValueJson } from "./gen/opentelemetry/proto/common/v1/common_pb.js";
import { hideSecrets, hideSecretsIn } from "./hide-secrets.ts";
import { listLogs } from "./log-store.ts";
import { listMetrics, readMetric } from "./metric-store.ts";
import { requireLocalHost } from "./middleware.ts";
import { projectOf } from "./projects.ts";
import { traceOutline } from "./trace-outline.ts";

const MINUTE_MS = 60_000;
const MAX_ROWS = 100;
const DEFAULT_ROWS = 20;
const LEVELS = { debug: 0, info: 9, warning: 13, error: 17 };
const INSTRUCTIONS = `Telemetry of the app the user runs on this computer.
To find out why something is slow or fails, start with list_errors or list_traces, open one with get_trace, then read a single span with get_span.
Passwords, tokens and emails are replaced with [hidden].`;

const readOnly = { readOnlyHint: true, openWorldHint: false };
const lastMinutes = z
  .number()
  .positive()
  .optional()
  .describe("Only data from this many last minutes. Everything stored without it.");
const limit = z.number().int().min(1).max(MAX_ROWS).default(DEFAULT_ROWS);
const query = z
  .string()
  .default("")
  .describe('Words to find, or attributes as key=value. Quote values with spaces: a="b c".');

export function createMcp(db: Database) {
  return new Hono()
    .use(requireLocalHost)
    .post("/", async (c) => {
      const server = createServer(db, projectOf(c.req.header(PROJECT_HEADER)));
      const transport = new WebStandardStreamableHTTPServerTransport({ enableJsonResponse: true });
      await server.connect(transport);
      return transport.handleRequest(c.req.raw);
    })
    .all("/", (c) => c.body(null, 405, { allow: "POST" }));
}

function createServer(db: Database, projectId: string) {
  const server = new McpServer(
    { name: "otel-gui", version: "1.0.0" },
    { instructions: INSTRUCTIONS },
  );

  server.registerTool(
    "list_traces",
    {
      description: "Lists traces, one row for each request or job.",
      inputSchema: {
        query,
        only_errors: z.boolean().default(false),
        longer_than_ms: z.number().int().nonnegative().optional(),
        sort: z.enum(["start", "duration", "spans", "errors"]).default("start"),
        last_minutes: lastMinutes,
        limit,
      },
      annotations: readOnly,
    },
    (input) =>
      answer(
        listTraces(db, projectId, {
          query: input.query,
          errors: input.only_errors,
          pinned: false,
          longerThan: input.longer_than_ms,
          sort: input.sort,
          limit: input.limit,
          ...since(input.last_minutes),
        }).map(({ startTimeUnixNano, durationNano, ...trace }) => ({
          ...trace,
          startedAt: toDate(startTimeUnixNano),
          durationMs: Number(durationNano) / 1e6,
        })),
      ),
  );

  server.registerTool(
    "get_trace",
    {
      description:
        "Shows a trace as an indented tree of spans with their service, start, duration and error. Repeated calls share one line.",
      inputSchema: { trace_id: z.string() },
      annotations: readOnly,
    },
    ({ trace_id: traceId }) => {
      const spans = getSpans(db, projectId, traceId);
      return spans.length === 0 ? failure("Trace not found") : text(traceOutline(spans));
    },
  );

  server.registerTool(
    "get_span",
    {
      description: "Reads one span with its attributes, events, stack trace and logs.",
      inputSchema: { trace_id: z.string(), span_id: z.string() },
      annotations: readOnly,
    },
    ({ trace_id: traceId, span_id: spanId }) => {
      const span = getSpans(db, projectId, traceId).find((stored) => stored.spanId === spanId);
      if (!span) return failure("Span not found");
      const logs = listLogs(db, projectId, { query: "", minSeverity: 0, traceId, limit: 2000 });
      return answer({
        ...span,
        startTimeUnixNano: undefined,
        endTimeUnixNano: undefined,
        startedAt: toDate(span.startTimeUnixNano),
        durationMs: Number(BigInt(span.endTimeUnixNano) - BigInt(span.startTimeUnixNano)) / 1e6,
        attributes: toObject(span.attributes),
        resourceAttributes: toObject(span.resourceAttributes),
        events: span.events.map(({ name, attributes }) => ({
          name,
          attributes: toObject(attributes),
        })),
        logs: logs.filter((log) => log.spanId === spanId).map(toShortLog),
      });
    },
  );

  server.registerTool(
    "search_logs",
    {
      description: "Finds logs, newest first.",
      inputSchema: {
        query,
        level: z
          .enum(["debug", "info", "warning", "error"])
          .default("debug")
          .describe("Least severe level"),
        service: z.string().optional(),
        trace_id: z.string().optional(),
        last_minutes: lastMinutes,
        limit,
      },
      annotations: readOnly,
    },
    (input) =>
      answer(
        listLogs(db, projectId, {
          query: input.query,
          minSeverity: LEVELS[input.level],
          service: input.service,
          traceId: input.trace_id,
          limit: input.limit,
          ...since(input.last_minutes),
        }).map(toShortLog),
      ),
  );

  server.registerTool(
    "list_errors",
    {
      description:
        "Lists failures with the same error in one row: type, message, stack, how often and the newest traces.",
      inputSchema: { last_minutes: lastMinutes, limit },
      annotations: readOnly,
    },
    (input) =>
      answer(
        (listErrors(db, projectId, since(input.last_minutes))?.errors ?? [])
          .slice(0, input.limit)
          .map(({ occurrences, firstSeen, lastSeen, id: _id, counts: _counts, ...error }) => ({
            ...error,
            firstSeen: toDate(firstSeen),
            lastSeen: toDate(lastSeen),
            newest: occurrences.slice(0, 3).map(({ traceId, spanId }) => ({ traceId, spanId })),
          })),
      ),
  );

  server.registerTool(
    "list_services",
    {
      description:
        "Shows calls, failures, median and 95th percentile of each service, or of each operation of one service.",
      inputSchema: { service: z.string().optional(), last_minutes: lastMinutes },
      annotations: readOnly,
    },
    (input) =>
      answer(
        (
          summarizeCalls(db, projectId, { service: input.service, ...since(input.last_minutes) })
            ?.rows ?? []
        ).map(({ name, calls, failed, median, p95 }) => ({
          name,
          calls,
          failed,
          medianMs: median,
          p95Ms: p95,
        })),
      ),
  );

  server.registerTool(
    "list_database_queries",
    {
      description:
        "Lists database queries of all traces, those that took the most time in total first. Values are replaced with ?.",
      inputSchema: { last_minutes: lastMinutes, limit },
      annotations: readOnly,
    },
    (input) =>
      answer(
        (listQueries(db, projectId, since(input.last_minutes))?.queries ?? [])
          .toSorted((a, b) => b.total - a.total)
          .slice(0, input.limit)
          .map(({ text: sql, system, service, count, failed, total, median, p95, ...rest }) => ({
            query: sql,
            system,
            service,
            count,
            failed,
            totalMs: total,
            medianMs: median,
            p95Ms: p95,
            mostInOneTrace: rest.mostRepeated,
            slowest: rest.slowest
              .slice(0, 3)
              .map(({ traceId, spanId, duration }) => ({ traceId, spanId, durationMs: duration })),
          })),
      ),
  );

  server.registerTool(
    "list_metrics",
    { description: "Lists the names, kinds and units of metrics.", annotations: readOnly },
    () => answer(listMetrics(db, projectId)),
  );

  server.registerTool(
    "read_metric",
    {
      description:
        "Reads a metric over time. Counters are per second, histograms have average, p50, p95 and p99.",
      inputSchema: {
        name: z.string(),
        group_by: z.string().optional().describe("Attribute to split by"),
        last_minutes: lastMinutes,
      },
      annotations: readOnly,
    },
    (input) => {
      const metric = readMetric(db, projectId, {
        name: input.name,
        groupBy: input.group_by,
        ...since(input.last_minutes),
      });
      return metric ? answer(metric) : failure("Metric not found");
    },
  );

  return server;
}

function since(minutes: number | undefined) {
  return minutes === undefined ? {} : { from: Math.round(Date.now() - minutes * MINUTE_MS) };
}

function toShortLog(log: ReturnType<typeof listLogs>[number]) {
  const { timeUnixNano, severity, severityText, service, body, eventName, traceId, spanId } = log;
  return {
    time: toDate(timeUnixNano),
    severity: severityText || severity,
    service,
    message: body || eventName,
    traceId,
    spanId,
    attributes: toObject(log.attributes),
  };
}

function toObject(attributes: KeyValueJson[] = []): Record<string, unknown> {
  return Object.fromEntries(attributes.map(({ key = "", value }) => [key, toPlain(value)]));
}

function toPlain(value: KeyValueJson["value"]): unknown {
  if (value?.arrayValue) {
    return (value.arrayValue.values ?? []).map(toPlain);
  } else if (value?.kvlistValue) {
    return toObject(value.kvlistValue.values);
  } else {
    return Object.values(value ?? {})[0] ?? null;
  }
}

function toDate(unixNano: string) {
  return new Date(Number(unixNano) / 1e6).toISOString();
}

function answer(value: unknown) {
  return { content: [{ type: "text" as const, text: JSON.stringify(hideSecretsIn(value)) }] };
}

function text(value: string) {
  return { content: [{ type: "text" as const, text: hideSecrets(value) }] };
}

function failure(message: string) {
  return { content: [{ type: "text" as const, text: message }], isError: true };
}
