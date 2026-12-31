import { parseTimeWindow } from "./time-window.ts";
import type { TimeWindow } from "./time-window.ts";

const ERROR_SORTS = ["last", "count"] as const;
const QUERY_SORTS = ["total", "count", "p95", "repeats"] as const;
const CALL_SORTS = ["calls", "failed", "median", "p95"] as const;

export type ErrorSort = (typeof ERROR_SORTS)[number];
export type QuerySort = (typeof QUERY_SORTS)[number];
export type CallSort = (typeof CALL_SORTS)[number];

export interface ErrorFilters extends TimeWindow {
  query?: string;
  sort?: ErrorSort;
  error?: string;
}

export interface QueryFilters extends TimeWindow {
  query?: string;
  sort?: QuerySort;
  selected?: string;
}

export interface ServiceFilters extends TimeWindow {
  view?: "map";
  sort?: CallSort;
  service?: string;
  before?: string;
  after?: string;
}

export function parseErrorFilters(search: Record<string, unknown>): ErrorFilters {
  const { query, sort, error } = search;
  return {
    ...parseTimeWindow(search),
    query: query === undefined ? undefined : String(query),
    sort: ERROR_SORTS.find((name) => name === sort),
    error: error === undefined ? undefined : String(error),
  };
}

export function parseQueryFilters(search: Record<string, unknown>): QueryFilters {
  const { query, sort, selected } = search;
  return {
    ...parseTimeWindow(search),
    query: query === undefined ? undefined : String(query),
    sort: QUERY_SORTS.find((name) => name === sort),
    selected: selected === undefined ? undefined : String(selected),
  };
}

export function parseServiceFilters(search: Record<string, unknown>): ServiceFilters {
  const { sort, service, view, before, after } = search;
  return {
    ...parseTimeWindow(search),
    view: view === "map" ? view : undefined,
    sort: CALL_SORTS.find((name) => name === sort),
    service: service === undefined ? undefined : String(service),
    before: before === undefined ? undefined : String(before),
    after: after === undefined ? undefined : String(after),
  };
}
