import type { MetricSummary } from "./queries.ts";
import { parseTimeWindow } from "./time-window.ts";
import type { TimeWindow } from "./time-window.ts";

const KINDS: readonly MetricSummary["kind"][] = ["gauge", "counter", "sum", "histogram"];
const STATS = ["percentiles", "average", "rate"] as const;

export type MetricStat = (typeof STATS)[number];

export interface MetricFilters extends TimeWindow {
  name?: string;
  kind?: MetricSummary["kind"];
  groupBy?: string;
  stat?: MetricStat;
}

export function parseMetricFilters(search: Record<string, unknown>): MetricFilters {
  const { name, kind, groupBy, stat } = search;
  return {
    ...parseTimeWindow(search),
    name: name === undefined ? undefined : String(name),
    kind: KINDS.find((known) => known === kind),
    groupBy: groupBy === undefined ? undefined : String(groupBy),
    stat: STATS.find((known) => known === stat),
  };
}
