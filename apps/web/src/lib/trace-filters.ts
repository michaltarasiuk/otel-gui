import { parseTimeWindow } from "./time-window.ts";
import type { TimeWindow } from "./time-window.ts";

const SORTS = ["start", "duration", "spans", "errors"] as const;

export type TraceSort = (typeof SORTS)[number];

export interface TraceFilters extends TimeWindow {
  query?: string;
  errors?: boolean;
  pinned?: boolean;
  longerThan?: number;
  sort?: TraceSort;
  chart?: "duration";
}

export const NO_FILTERS: TraceFilters = {
  query: undefined,
  errors: undefined,
  pinned: undefined,
  longerThan: undefined,
  last: undefined,
  from: undefined,
  to: undefined,
};

export function parseTraceFilters(search: Record<string, unknown>): TraceFilters {
  const { query, errors, pinned, longerThan, sort, chart } = search;
  const isLength = Number.isSafeInteger(longerThan) && Number(longerThan) >= 0;
  return {
    ...parseTimeWindow(search),
    query: query === undefined ? undefined : String(query),
    errors: errors === true ? true : undefined,
    pinned: pinned === true || undefined,
    longerThan: isLength ? Number(longerThan) : undefined,
    sort: SORTS.find((name) => name === sort),
    chart: chart === "duration" ? chart : undefined,
  };
}

export function isFiltering(filters: TraceFilters) {
  return Object.entries(filters).some(
    ([name, value]) => name !== "sort" && name !== "chart" && value !== undefined,
  );
}
