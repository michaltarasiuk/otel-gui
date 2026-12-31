import { queryOptions } from "@tanstack/react-query";
import type { InferResponseType } from "hono/client";
import { api } from "./api.ts";
import { rememberServices } from "./services.ts";
import { buildSpanTree } from "./span-tree.ts";

export type TraceSummary = InferResponseType<typeof api.traces.$get>["traces"][number];
export type Span = InferResponseType<(typeof api.traces)[":traceId"]["$get"], 200>["spans"][number];

const REFRESH_MS = 3000;
const TRACE_STALE_MS = 10_000;

export const tracesQuery = queryOptions({
  queryKey: ["traces"],
  queryFn: async () => {
    const res = await api.traces.$get();
    if (!res.ok) throw new Error(`API responded with ${res.status}`);
    const { traces } = await res.json();
    rememberServices(traces.map(({ service }) => service));
    return traces;
  },
  refetchInterval: REFRESH_MS,
});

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
    select: toSpanTree,
    staleTime: TRACE_STALE_MS,
    refetchInterval: ({ state }) => (state.status === "error" ? REFRESH_MS : false),
  });
}

function toSpanTree(spans: Span[] | null) {
  return spans && buildSpanTree(spans);
}
