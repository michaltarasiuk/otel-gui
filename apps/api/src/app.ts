import { zValidator } from "@hono/zod-validator";
import type { Database } from "better-sqlite3";
import { Hono } from "hono";
import * as z from "zod";
import {
  commonAttributes,
  countSpans,
  DEFAULT_PROJECT_ID,
  deleteTraces,
  getSpans,
  listServices,
  listTraces,
  traceHistogram,
  usualDuration,
} from "./db.ts";
import { requireLocalHost } from "./middleware.ts";

export type AppType = ReturnType<typeof createApp>;

const MAX_LISTED_TRACES = 2000;

const TimeLimit = z.coerce.number().int().nonnegative().optional();

const TraceFiltersQuery = z.object({
  query: z.string().default(""),
  errors: z.stringbool().default(false),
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

export function createApp(db: Database) {
  // Keep routes chained: the web app's typed client is inferred from this expression.
  return new Hono()
    .basePath("/api")
    .use(requireLocalHost)
    .get("/health", (c) => c.json({ status: "ok" }, 200))
    .get("/services", (c) => c.json({ services: listServices(db, DEFAULT_PROJECT_ID) }, 200))
    .get("/usual-duration", zValidator("query", OperationQuery), (c) =>
      c.json(usualDuration(db, DEFAULT_PROJECT_ID, c.req.valid("query")), 200),
    )
    .get("/traces/histogram", zValidator("query", TraceFiltersQuery), (c) =>
      c.json({ histogram: traceHistogram(db, DEFAULT_PROJECT_ID, c.req.valid("query")) }, 200),
    )
    .get("/traces/common", zValidator("query", ComparedTracesQuery), (c) =>
      c.json(commonAttributes(db, DEFAULT_PROJECT_ID, c.req.valid("query")), 200),
    )
    .get("/traces", zValidator("query", ListedTracesQuery), (c) =>
      c.json({ traces: listTraces(db, DEFAULT_PROJECT_ID, c.req.valid("query")) }, 200),
    )
    .delete("/traces", (c) => {
      deleteTraces(db, DEFAULT_PROJECT_ID);
      return c.body(null, 204);
    })
    .get("/traces/:traceId/span-count", (c) =>
      c.json({ spanCount: countSpans(db, DEFAULT_PROJECT_ID, c.req.param("traceId")) }, 200),
    )
    .get("/traces/:traceId", (c) => {
      const spans = getSpans(db, DEFAULT_PROJECT_ID, c.req.param("traceId"));
      if (spans.length > 0) {
        return c.json({ spans }, 200);
      } else {
        return c.json({ message: "Trace not found" }, 404);
      }
    });
}
