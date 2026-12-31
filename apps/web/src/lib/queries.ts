import { keepPreviousData, queryOptions } from "@tanstack/react-query";
import type { InferResponseType } from "hono/client";
import { api } from "./api.ts";
import { rememberServices } from "./services.ts";
import { timeLimits } from "./time-window.ts";
import type { TraceFilters } from "./trace-filters.ts";

export type TraceSummary = InferResponseType<typeof api.traces.$get, 200>["traces"][number];
export type Span = InferResponseType<(typeof api.traces)[":traceId"]["$get"], 200>["spans"][number];

const REFRESH_MS = 1000;
const TRACE_STALE_MS = 10_000;

export function tracesQuery(filters: TraceFilters) {
  return queryOptions({
    queryKey: ["traces", filters],
    queryFn: async () => {
      const res = await api.traces.$get({
        query: { ...filterParameters(filters), sort: filters.sort },
      });
      if (!res.ok) throw new Error(`API responded with ${res.status}`);
      const { traces } = await res.json();
      rememberServices(traces.map(({ service }) => service));
      return { filters, traces };
    },
    placeholderData: keepPreviousData,
    refetchInterval: REFRESH_MS,
  });
}

export function traceHistogramQuery(filters: TraceFilters) {
  return queryOptions({
    queryKey: ["traces", "histogram", { ...filters, sort: undefined }],
    queryFn: async () => {
      const res = await api.traces.histogram.$get({ query: filterParameters(filters) });
      if (!res.ok) throw new Error(`API responded with ${res.status}`);
      const { histogram } = await res.json();
      return histogram;
    },
    placeholderData: keepPreviousData,
    refetchInterval: REFRESH_MS,
  });
}

function filterParameters({ query, errors, longerThan, ...window }: TraceFilters) {
  return {
    query,
    errors: errors?.toString(),
    longerThan: longerThan?.toString(),
    ...timeLimits(window),
  };
}

export function traceQuery(traceId: string) {
  return queryOptions({
    queryKey: ["traces", traceId],
    queryFn: async () => {
      const res = await api.traces[":traceId"].$get({ param: { traceId } });
      const { ok, status } = res;
      if (status === 404) return null;
      if (!ok) throw new Error(`API responded with ${status}`);
      const { spans } = await res.json();
      rememberServices(spans.map(({ service }) => service));
      return spans;
    },
    staleTime: TRACE_STALE_MS,
    refetchInterval: ({ state }) => (state.status === "error" ? REFRESH_MS : false),
  });
}
