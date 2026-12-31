import { parseTimeWindow } from "./time-window.ts";
import type { TimeWindow } from "./time-window.ts";

const SORTS = ["start", "duration", "spans", "errors"] as const;

export type TraceSort = (typeof SORTS)[number];

export interface TraceFilters extends TimeWindow {
  query?: string;
  errors?: boolean;
  longerThan?: number;
  sort?: TraceSort;
  chart?: "duration";
}

export const NO_FILTERS: TraceFilters = {
  query: undefined,
  errors: undefined,
  longerThan: undefined,
  last: undefined,
  from: undefined,
  to: undefined,
};

export function parseTraceFilters(search: Record<string, unknown>) {
  const { query, errors, longerThan } = search;
  const filters: TraceFilters = parseTimeWindow(search);
  if (query !== undefined) filters.query = String(query);
  if (errors === true) filters.errors = true;
  if (Number.isSafeInteger(longerThan) && Number(longerThan) >= 0) {
    filters.longerThan = Number(longerThan);
  }
  const sort = SORTS.find((name) => name === search.sort);
  if (sort) filters.sort = sort;
  if (search.chart === "duration") filters.chart = "duration";
  return filters;
}

export function isFiltering(filters: TraceFilters) {
  return Object.entries(filters).some(
    ([name, value]) => name !== "sort" && name !== "chart" && value !== undefined,
  );
}
