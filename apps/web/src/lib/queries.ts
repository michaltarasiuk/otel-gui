import { hashKey, keepPreviousData, queryOptions } from "@tanstack/react-query";
import type { QueryKey } from "@tanstack/react-query";
import type { InferResponseType } from "hono/client";
import { api } from "./api.ts";
import { nanosToMillis } from "./format.ts";
import type { DurationSelection } from "./duration-chart.ts";
import { minSeverity } from "./log-filters.ts";
import type { LogFilters } from "./log-filters.ts";
import type { MetricFilters } from "./metric-filters.ts";
import { isPreloadingServices, loadServices, rememberServices } from "./services.ts";
import type { Timeline } from "./timeline.ts";
import { timeLimits } from "./time-window.ts";
import type { TimeWindow } from "./time-window.ts";
import type { TraceFilters } from "./trace-filters.ts";

export type TraceSummary = InferResponseType<typeof api.traces.$get, 200>["traces"][number];
export type Log = InferResponseType<typeof api.logs.$get, 200>["logs"][number];
export type Metric = NonNullable<InferResponseType<typeof api.metrics.data.$get, 200>["metric"]>;
export type MetricSummary = InferResponseType<typeof api.metrics.$get, 200>["metrics"][number];
export type ErrorGroup = NonNullable<
  InferResponseType<typeof api.errors.$get, 200>["found"]
>["errors"][number];
export type DatabaseQuery = NonNullable<
  InferResponseType<typeof api.queries.$get, 200>["found"]
>["queries"][number];
export type LogPattern = InferResponseType<typeof api.logs.patterns.$get, 200>["patterns"][number];
export type CallSummary = NonNullable<
  InferResponseType<typeof api.calls.$get, 200>["summary"]
>["rows"][number];
export type ServiceVersion = InferResponseType<typeof api.versions.$get, 200>["versions"][number];
export type SeparatedTraces = InferResponseType<
  (typeof api.traces)[":traceId"]["separated"]["$get"],
  200
>;
export type NewError = InferResponseType<typeof api.errors.new.$get, 200>["errors"][number];
export type ServiceMap = InferResponseType<(typeof api)["service-map"]["$get"], 200>;
export type CommonAttribute = InferResponseType<
  typeof api.traces.common.$get,
  200
>["attributes"][number];
export type Span = InferResponseType<(typeof api.traces)[":traceId"]["$get"], 200>["spans"][number];

export interface TraceList {
  filters: TraceFilters;
  traces: TraceSummary[];
}

const REFRESH_MS = 1000;
const MAX_REFRESH_MS = 10_000;
const WAIT_FACTOR = 10;
const MAX_TRACE_LOGS = "2000";
const MIN_USUAL_CALLS = 3;
const PROJECTS_REFETCH_MS = 10_000;
const TRACE_STALE_MS = 10_000;
const refreshWaits = new Map<string, number>();

export function tracesQuery(filters: TraceFilters, limit?: number) {
  return liveQuery(["traces", { ...filters, limit }], async () => {
    const res = await api.traces.$get({
      query: { ...filterParameters(filters), sort: filters.sort, limit: limit?.toString() },
    });
    if (!res.ok) throw new Error(`API responded with ${res.status}`);
    const { traces } = await res.json();
    await rememberServices(traces.map(({ service }) => service));
    return { filters, traces };
  });
}

export function traceHistogramQuery(filters: TraceFilters) {
  return liveQuery(
    ["traces", "histogram", { ...filters, sort: undefined, chart: undefined }],
    async () => {
      const res = await api.traces.histogram.$get({ query: filterParameters(filters) });
      if (!res.ok) throw new Error(`API responded with ${res.status}`);
      const { histogram } = await res.json();
      return toTimeline(histogram, ({ traces, failed }) => [failed, traces - failed]);
    },
  );
}

export function logsQuery(filters: LogFilters, limit?: number) {
  return liveQuery(["logs", filters, limit], async () => {
    const res = await api.logs.$get({
      query: { ...logParameters(filters), limit: limit?.toString() },
    });
    if (!res.ok) throw new Error(`API responded with ${res.status}`);
    const { logs } = await res.json();
    await rememberServices(logs.map(({ service }) => service));
    return { filters, logs };
  });
}

export function logPatternsQuery(filters: LogFilters) {
  return liveQuery(["logs", "patterns", filters], async () => {
    const res = await api.logs.patterns.$get({ query: logParameters(filters) });
    if (!res.ok) throw new Error(`API responded with ${res.status}`);
    const found = await res.json();
    await rememberServices(found.patterns.map(({ service }) => service));
    return { filters, ...found };
  });
}

export function logHistogramQuery(filters: LogFilters) {
  return liveQuery(["logs", "histogram", filters], async () => {
    const res = await api.logs.histogram.$get({ query: logParameters(filters) });
    if (!res.ok) throw new Error(`API responded with ${res.status}`);
    const { histogram } = await res.json();
    return toTimeline(histogram, ({ errors, warnings, others }) => [errors, warnings, others]);
  });
}

export function metricsQuery() {
  return liveQuery(["metrics"], async () => {
    const res = await api.metrics.$get();
    if (!res.ok) throw new Error(`API responded with ${res.status}`);
    return (await res.json()).metrics;
  });
}

export function metricQuery(
  { name, kind }: MetricSummary,
  { groupBy, last, from, to }: MetricFilters,
) {
  return liveQuery(["metrics", name, kind, { groupBy, last, from, to }], async () => {
    const res = await api.metrics.data.$get({
      query: { name, kind, groupBy, ...timeLimits({ last, from, to }) },
    });
    if (!res.ok) throw new Error(`API responded with ${res.status}`);
    const { metric } = await res.json();
    if (groupBy === "service.name") {
      const services = metric?.groups.map((group) => group.name) ?? [];
      await rememberServices(services.filter((service) => service !== ""));
    }
    return metric;
  });
}

export function newErrorsQuery(since: number) {
  return {
    ...liveQuery(["errors", "new", since], async () => {
      const res = await api.errors.new.$get({ query: { since: String(since) } });
      if (!res.ok) throw new Error(`API responded with ${res.status}`);
      return (await res.json()).errors;
    }),
    refetchIntervalInBackground: true,
  };
}

export function separatedTracesQuery(traceId: string) {
  return liveQuery(["traces", traceId, "separated"], async () => {
    const res = await api.traces[":traceId"].separated.$get({ param: { traceId } });
    if (!res.ok) throw new Error(`API responded with ${res.status}`);
    return await res.json();
  });
}

export function pinsQuery() {
  return liveQuery(["pins"], async () => {
    const res = await api.pins.$get();
    if (!res.ok) throw new Error(`API responded with ${res.status}`);
    const { pins } = await res.json();
    return Object.fromEntries(pins.map(({ traceId, note }) => [traceId, note]));
  });
}

export function versionsQuery({ last, from, to }: TimeWindow, service: string) {
  return liveQuery(["versions", { service, last, from, to }], async () => {
    const res = await api.versions.$get({ query: { service, ...timeLimits({ last, from, to }) } });
    if (!res.ok) throw new Error(`API responded with ${res.status}`);
    return (await res.json()).versions;
  });
}

export function healthQuery() {
  return queryOptions({
    queryKey: ["health"],
    queryFn: async () => {
      const res = await api.health.$get();
      if (!res.ok) throw new Error(`API responded with ${res.status}`);
      return res.json();
    },
  });
}

export function projectsQuery() {
  return queryOptions({
    queryKey: ["projects"],
    queryFn: async () => {
      const res = await api.projects.$get();
      if (!res.ok) throw new Error(`API responded with ${res.status}`);
      return (await res.json()).projects;
    },
    refetchInterval: PROJECTS_REFETCH_MS,
  });
}

export function errorsQuery({ last, from, to }: TimeWindow) {
  return liveQuery(["errors", { last, from, to }], async () => {
    const res = await api.errors.$get({ query: timeLimits({ last, from, to }) });
    if (!res.ok) throw new Error(`API responded with ${res.status}`);
    const { found } = await res.json();
    const errors = found?.errors ?? [];
    await rememberServices(errors.map(({ service }) => service));
    return { errors, isCut: found?.isCut ?? false };
  });
}

export function databaseQueriesQuery({ last, from, to }: TimeWindow) {
  return liveQuery(["queries", { last, from, to }], async () => {
    const res = await api.queries.$get({ query: timeLimits({ last, from, to }) });
    if (!res.ok) throw new Error(`API responded with ${res.status}`);
    const { found } = await res.json();
    const queries = found?.queries ?? [];
    await rememberServices(queries.map(({ service }) => service));
    return { queries, isCut: found?.isCut ?? false };
  });
}

export function callsQuery({ last, from, to }: TimeWindow, service?: string) {
  return liveQuery(["calls", { service, last, from, to }], async () => {
    const res = await api.calls.$get({ query: { service, ...timeLimits({ last, from, to }) } });
    if (!res.ok) throw new Error(`API responded with ${res.status}`);
    const rows = (await res.json()).summary?.rows ?? [];
    if (service === undefined) await rememberServices(rows.map(({ name }) => name));
    return rows;
  });
}

export function serviceMapQuery({ last, from, to }: TimeWindow) {
  return liveQuery(["service-map", { last, from, to }], async () => {
    const res = await api["service-map"].$get({ query: timeLimits({ last, from, to }) });
    if (!res.ok) throw new Error(`API responded with ${res.status}`);
    const map = await res.json();
    await rememberServices(map.services.map(({ name }) => name));
    return map;
  });
}

export function servicesQuery() {
  return liveQuery(["services"], loadServices);
}

export function traceLogsQuery(traceId: string) {
  return liveQuery(["logs", "trace", traceId], async () => {
    const res = await api.logs.$get({ query: { traceId, limit: MAX_TRACE_LOGS } });
    if (!res.ok) throw new Error(`API responded with ${res.status}`);
    const { logs } = await res.json();
    return logs.toReversed();
  });
}

function logParameters({ query, level, service, last, from, to }: LogFilters) {
  return {
    query,
    service,
    minSeverity: String(minSeverity(level)),
    ...timeLimits({ last, from, to }),
  };
}

function toTimeline<Bucket extends { start: number }>(
  histogram: { from: number; to: number; step: number; buckets: Bucket[] } | null,
  countsOf: (bucket: Bucket) => number[],
): Timeline | null {
  return (
    histogram && {
      ...histogram,
      buckets: histogram.buckets.map((bucket) => ({
        start: bucket.start,
        counts: countsOf(bucket),
      })),
    }
  );
}

export function commonAttributesQuery(filters: TraceFilters, selection: DurationSelection) {
  const { from, to, shortest, longest } = selection;
  return queryOptions({
    queryKey: ["traces", "common", { ...filters, sort: undefined, chart: undefined }, selection],
    queryFn: async () => {
      const res = await api.traces.common.$get({
        query: {
          ...filterParameters(filters),
          startedFrom: String(from),
          startedTo: String(to),
          shortest: String(shortest),
          longest: String(longest),
        },
      });
      if (!res.ok) throw new Error(`API responded with ${res.status}`);
      return await res.json();
    },
    placeholderData: keepPreviousData,
  });
}

export function usualDurationQuery({ service, name, traceId }: Span) {
  return queryOptions({
    queryKey: ["traces", "usual-duration", service, name, traceId],
    queryFn: async () => {
      const res = await api["usual-duration"].$get({ query: { service, name, traceId } });
      if (!res.ok) throw new Error(`API responded with ${res.status}`);
      const { calls, medianNano } = await res.json();
      return calls < MIN_USUAL_CALLS ? null : nanosToMillis(medianNano);
    },
    staleTime: TRACE_STALE_MS,
  });
}

function liveQuery<Data>(queryKey: QueryKey, load: () => Promise<Data>) {
  const hash = hashKey(queryKey);
  return queryOptions({
    queryKey,
    queryFn: async () => {
      const waitsForServices = isPreloadingServices();
      const started = performance.now();
      const data = await load();
      const wait = waitsForServices ? 0 : (performance.now() - started) * WAIT_FACTOR;
      refreshWaits.set(hash, Math.min(Math.max(wait, REFRESH_MS), MAX_REFRESH_MS));
      return data;
    },
    placeholderData: keepPreviousData,
    refetchInterval: () => refreshWaits.get(hash) ?? REFRESH_MS,
  });
}

function filterParameters({ query, errors, pinned, longerThan, last, from, to }: TraceFilters) {
  return {
    query,
    errors: errors?.toString(),
    pinned: pinned?.toString(),
    longerThan: longerThan?.toString(),
    ...timeLimits({ last, from, to }),
  };
}

export function spanCountQuery(traceId: string) {
  return liveQuery(["traces", traceId, "span-count"], async () => {
    const res = await api.traces[":traceId"]["span-count"].$get({ param: { traceId } });
    if (!res.ok) throw new Error(`API responded with ${res.status}`);
    const { spanCount } = await res.json();
    return spanCount;
  });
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
      await rememberServices(spans.map(({ service }) => service));
      return spans;
    },
    staleTime: TRACE_STALE_MS,
    refetchInterval: ({ state }) => (state.status === "error" ? REFRESH_MS : false),
  });
}
