import { createFileRoute, Outlet, retainSearchParams } from "@tanstack/react-router";
import { parseTraceFilters } from "../lib/trace-filters.ts";

export const Route = createFileRoute("/_traces")({
  validateSearch: parseTraceFilters,
  search: {
    middlewares: [
      retainSearchParams(["query", "errors", "longerThan", "sort", "chart", "last", "from", "to"]),
    ],
  },
  component: Outlet,
});
