import { queryOptions } from "@tanstack/react-query";
import type { InferResponseType } from "hono/client";
import { api } from "./api.ts";
import { rememberServices } from "./services.ts";

export type TraceSummary = InferResponseType<typeof api.traces.$get>["traces"][number];
export type Span = InferResponseType<(typeof api.traces)[":traceId"]["$get"], 200>["spans"][number];

const LIST_REFRESH_MS = 3000;

export const tracesQuery = queryOptions({
  queryKey: ["traces"],
  queryFn: async () => {
    const res = await api.traces.$get();
    if (!res.ok) throw new Error(`API responded with ${res.status}`);
    const { traces } = await res.json();
    rememberServices(traces.map(({ service }) => service));
    return traces;
  },
  refetchInterval: LIST_REFRESH_MS,
});
