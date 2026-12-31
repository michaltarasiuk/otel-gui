import { noop } from "@tanstack/react-query";
import { createRootRoute, Outlet, retainSearchParams } from "@tanstack/react-router";
import { loadServices } from "../lib/services.ts";
import { parseTraceFilters } from "../lib/trace-filters.ts";

export const Route = createRootRoute({
  validateSearch: parseTraceFilters,
  search: {
    middlewares: [
      retainSearchParams(["query", "errors", "longerThan", "sort", "chart", "last", "from", "to"]),
    ],
  },
  loader: () => loadServices().catch(noop),
  staleTime: Infinity,
  component: Outlet,
});
