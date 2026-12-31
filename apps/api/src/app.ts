import { zValidator } from "@hono/zod-validator";
import type { Database } from "better-sqlite3";
import { Hono } from "hono";
import * as z from "zod";
import { summarizeCalls } from "./calls.ts";
import {
  commonAttributes,
  countSpans,
  deleteAll,
  getSpans,
  listServices,
  listTraces,
  traceHistogram,
  usualDuration,
} from "./db.ts";
import { listQueries } from "./database-queries.ts";
import { env } from "./env.ts";
import { listErrors } from "./errors.ts";
import { listLogs, logHistogram } from "./log-store.ts";
import { listMetrics, readMetric } from "./metric-store.ts";
import { checkLimits, Limits } from "./limits.ts";
import { logPatterns } from "./log-patterns.ts";
import { requireLocalHost } from "./middleware.ts";
import { PROJECT_HEADER } from "./constants.ts";
import { newErrors } from "./new-errors.ts";
import { listPins, pinTrace, unpinTrace } from "./pins.ts";
import { listProjects, projectOf } from "./projects.ts";
import { separatedTraces } from "./separated-traces.ts";
import { serviceMap } from "./service-map.ts";
import { compareVersions } from "./versions.ts";

export type AppType = ReturnType<typeof createApp>;

const MAX_LISTED_TRACES = 2000;
const MAX_LISTED_LOGS = 2000;
const MAX_SEVERITY = 24;
const MAX_NOTE_LENGTH = 500;

const TimeLimit = z.coerce.number().int().nonnegative().optional();

const TraceFiltersQuery = z.object({
  query: z.string().default(""),
  errors: z.stringbool().default(false),
  pinned: z.stringbool().default(false),
  longerThan: z.coerce.number().int().nonnegative().optional(),
  from: TimeLimit,
  to: TimeLimit,
});

const ComparedTracesQuery = TraceFiltersQuery.extend({
  startedFrom: z.coerce.number().nonnegative(),
  startedTo: z.coerce.number().nonnegative(),
  shortest: z.coerce.number().nonnegative(),
  longest: z.coerce.number().nonnegative(),
});

const OperationQuery = z.object({ service: z.string(), name: z.string(), traceId: z.string() });

const ListedTracesQuery = TraceFiltersQuery.extend({
  sort: z.enum(["start", "duration", "spans", "errors"]).default("start"),
  limit: z.coerce.number().int().min(1).max(MAX_LISTED_TRACES).default(100),
});

const LogFiltersQuery = z.object({
  query: z.string().default(""),
  minSeverity: z.coerce.number().int().min(0).max(MAX_SEVERITY).default(0),
  service: z.string().optional(),
  traceId: z.string().optional(),
  from: TimeLimit,
  to: TimeLimit,
});

const ListedLogsQuery = LogFiltersQuery.extend({
  limit: z.coerce.number().int().min(1).max(MAX_LISTED_LOGS).default(500),
});

const MetricQuery = z.object({
  kind: z.enum(["gauge", "counter", "sum", "histogram"]).optional(),
  name: z.string(),
  groupBy: z.string().optional(),
  from: TimeLimit,
  to: TimeLimit,
});

const Pin = z.object({ note: z.string().max(MAX_NOTE_LENGTH) });

const TimeQuery = z.object({ from: TimeLimit, to: TimeLimit });

const NewErrorsQuery = z.object({ since: z.coerce.number().int().nonnegative() });

const CallsQuery = z.object({ service: z.string().optional(), from: TimeLimit, to: TimeLimit });

const VersionsQuery = z.object({ service: z.string(), from: TimeLimit, to: TimeLimit });

export function createApp(db: Database) {
  // Keep routes chained: the web app's typed client is inferred from this expression.
  return new Hono<{ Variables: { projectId: string } }>()
    .basePath("/api")
    .use(requireLocalHost)
    .use(async (c, next) => {
      c.set("projectId", projectOf(c.req.header(PROJECT_HEADER)));
      await next();
    })
    .get("/projects", (c) => c.json({ projects: listProjects(db) }, 200))
    .get("/health", (c) => c.json({ status: "ok", grpcPort: env.GRPC_PORT }, 200))
    .get("/services", (c) => c.json({ services: listServices(db, c.var.projectId) }, 200))
    .get("/logs", zValidator("query", ListedLogsQuery), (c) =>
      c.json({ logs: listLogs(db, c.var.projectId, c.req.valid("query")) }, 200),
    )
    .get("/logs/histogram", zValidator("query", LogFiltersQuery), (c) =>
      c.json({ histogram: logHistogram(db, c.var.projectId, c.req.valid("query")) }, 200),
    )
    .get("/logs/patterns", zValidator("query", LogFiltersQuery), (c) =>
      c.json(logPatterns(db, c.var.projectId, c.req.valid("query")), 200),
    )
    .get("/metrics", (c) => c.json({ metrics: listMetrics(db, c.var.projectId) }, 200))
    .get("/metrics/data", zValidator("query", MetricQuery), (c) =>
      c.json({ metric: readMetric(db, c.var.projectId, c.req.valid("query")) }, 200),
    )
    .get("/errors", zValidator("query", TimeQuery), (c) =>
      c.json({ found: listErrors(db, c.var.projectId, c.req.valid("query")) }, 200),
    )
    .get("/errors/new", zValidator("query", NewErrorsQuery), (c) =>
      c.json({ errors: newErrors(db, c.var.projectId, c.req.valid("query").since) }, 200),
    )
    .get("/queries", zValidator("query", TimeQuery), (c) =>
      c.json({ found: listQueries(db, c.var.projectId, c.req.valid("query")) }, 200),
    )
    .get("/calls", zValidator("query", CallsQuery), (c) =>
      c.json({ summary: summarizeCalls(db, c.var.projectId, c.req.valid("query")) }, 200),
    )
    .post("/limits/check", zValidator("json", Limits), (c) =>
      c.json({ results: checkLimits(db, c.var.projectId, c.req.valid("json").limits) }, 200),
    )
    .get("/versions", zValidator("query", VersionsQuery), (c) =>
      c.json({ versions: compareVersions(db, c.var.projectId, c.req.valid("query")) }, 200),
    )
    .get("/service-map", zValidator("query", TimeQuery), (c) =>
      c.json(serviceMap(db, c.var.projectId, c.req.valid("query")), 200),
    )
    .get("/usual-duration", zValidator("query", OperationQuery), (c) =>
      c.json(usualDuration(db, c.var.projectId, c.req.valid("query")), 200),
    )
    .get("/traces/histogram", zValidator("query", TraceFiltersQuery), (c) =>
      c.json({ histogram: traceHistogram(db, c.var.projectId, c.req.valid("query")) }, 200),
    )
    .get("/traces/common", zValidator("query", ComparedTracesQuery), (c) =>
      c.json(commonAttributes(db, c.var.projectId, c.req.valid("query")), 200),
    )
    .get("/traces", zValidator("query", ListedTracesQuery), (c) =>
      c.json({ traces: listTraces(db, c.var.projectId, c.req.valid("query")) }, 200),
    )
    .delete("/data", (c) => {
      deleteAll(db, c.var.projectId);
      return c.body(null, 204);
    })
    .get("/pins", (c) => c.json({ pins: listPins(db, c.var.projectId) }, 200))
    .put("/traces/:traceId/pin", zValidator("json", Pin), (c) => {
      pinTrace(db, c.var.projectId, c.req.param("traceId"), c.req.valid("json").note);
      return c.body(null, 204);
    })
    .delete("/traces/:traceId/pin", (c) => {
      unpinTrace(db, c.var.projectId, c.req.param("traceId"));
      return c.body(null, 204);
    })
    .get("/traces/:traceId/separated", (c) =>
      c.json(separatedTraces(db, c.var.projectId, c.req.param("traceId")), 200),
    )
    .get("/traces/:traceId/span-count", (c) =>
      c.json({ spanCount: countSpans(db, c.var.projectId, c.req.param("traceId")) }, 200),
    )
    .get("/traces/:traceId", (c) => {
      const spans = getSpans(db, c.var.projectId, c.req.param("traceId"));
      if (spans.length > 0) {
        return c.json({ spans }, 200);
      } else {
        return c.json({ message: "Trace not found" }, 404);
      }
    });
}
