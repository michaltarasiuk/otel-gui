import { createFileRoute, retainSearchParams } from "@tanstack/react-router";
import { parseTraceFilters } from "../lib/trace-filters.ts";
import type { TraceFilters } from "../lib/trace-filters.ts";

const TRACES_PATH = /^\/(?:traces\/.+)?$/;
const retainFilters = retainSearchParams<TraceFilters>([
  "query",
  "errors",
  "pinned",
  "longerThan",
  "sort",
  "chart",
  "last",
  "from",
  "to",
]);

export const Route = createFileRoute("/_traces")({
  validateSearch: parseTraceFilters,
  search: {
    middlewares: [
      (context) =>
        TRACES_PATH.test(location.pathname) ? retainFilters(context) : context.next(context.search),
    ],
  },
});
