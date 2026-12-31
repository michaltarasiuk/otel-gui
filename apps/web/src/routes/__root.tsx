import { createRootRoute, Outlet, retainSearchParams } from "@tanstack/react-router";
import { parseTraceFilters } from "../lib/trace-filters.ts";

export const Route = createRootRoute({
  validateSearch: parseTraceFilters,
  search: { middlewares: [retainSearchParams(["query", "errors", "longerThan"])] },
  component: Outlet,
});
