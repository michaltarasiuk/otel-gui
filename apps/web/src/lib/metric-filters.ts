import { parseTimeWindow } from "./time-window.ts";
import type { TimeWindow } from "./time-window.ts";

const STATS = ["percentiles", "average", "rate"] as const;

export type MetricStat = (typeof STATS)[number];

export interface MetricFilters extends TimeWindow {
  name?: string;
  groupBy?: string;
  stat?: MetricStat;
}

export function parseMetricFilters(search: Record<string, unknown>): MetricFilters {
  const { name, groupBy, stat } = search;
  return {
    ...parseTimeWindow(search),
    name: name === undefined ? undefined : String(name),
    groupBy: groupBy === undefined ? undefined : String(groupBy),
    stat: STATS.find((known) => known === stat),
  };
}
