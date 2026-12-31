import type { MetricStat } from "./metric-filters.ts";
import type { Metric } from "./queries.ts";
import { serviceClass } from "./services.ts";

export interface LinePoint {
  time: number;
  value: number;
}

export interface Line {
  name: string;
  className: string;
  points: LinePoint[];
}

type MetricGroup = Metric["groups"][number];
type PointValue = Exclude<keyof MetricGroup["points"][number], "time">;

const COLORS = [
  "service-violet",
  "service-green",
  "service-orange",
  "service-blue",
  "service-yellow",
];
const PERCENTILES = [
  { key: "p50", className: "service-green" },
  { key: "p95", className: "service-orange" },
  { key: "p99", className: "service-violet" },
] as const;

export function linesOf(metric: Metric, stat: MetricStat, groupBy: string | undefined): Line[] {
  const { groups, kind } = metric;
  const [first] = groups;
  if (kind === "histogram" && stat === "percentiles" && groupBy === undefined) {
    return first
      ? PERCENTILES.map(({ key, className }) => ({
          name: key,
          className,
          points: pointsOf(first, key),
        }))
      : [];
  }

  const value = kind === "histogram" ? valueOf(stat) : "value";
  return groups.map((group, index) => ({
    name: groupBy === undefined ? metric.name : group.name || "(none)",
    className:
      groupBy === "service.name" ? serviceClass(group.name) : (COLORS[index] ?? COLORS[0]!),
    points: pointsOf(group, value),
  }));
}

function valueOf(stat: MetricStat): PointValue {
  return stat === "percentiles" ? "p95" : stat === "average" ? "average" : "value";
}

function pointsOf({ points }: MetricGroup, key: PointValue) {
  return points.flatMap((point) => {
    const value = point[key];
    return value === null ? [] : [{ time: point.time, value }];
  });
}
