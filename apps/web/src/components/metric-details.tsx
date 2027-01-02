import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { SkeletonBox } from "skullet/react";
import { cn } from "#/lib/cn.ts";
import type { MetricFilters } from "#/lib/metric-filters.ts";
import { formatMetric } from "#/lib/metric-format.ts";
import { linesOf } from "#/lib/metric-lines.ts";
import type { Line } from "#/lib/metric-lines.ts";
import { metricQuery } from "#/lib/queries.ts";
import type { MetricSummary } from "#/lib/queries.ts";
import { useQueryState } from "#/lib/query-state.ts";
import type { TimeRange } from "#/lib/range.ts";
import { DataTable, SkeletonCell, SkeletonRows } from "./data-table.tsx";
import { LineChart } from "./line-chart.tsx";
import { MetricControls } from "./metric-controls.tsx";
import { Message, Unreachable } from "./page.tsx";

const SKELETON_WIDTHS = [140];
const SKELETON_GRID_LINES = [0, 1, 2, 3];

interface MetricDetailsProps {
  summary: MetricSummary;
  filters: MetricFilters;
  onFiltersChange: (filters: MetricFilters) => void;
  onOpenTrace: (traceId: string, spanId: string) => void;
}

export function MetricDetails(props: MetricDetailsProps) {
  const { summary, filters, onFiltersChange, onOpenTrace } = props;
  const { name, unit, kind, description } = summary;
  const { groupBy, stat = "percentiles" } = filters;
  const { data: metric, isError, isOutdated } = useQueryState(metricQuery(summary, filters));
  const lines = metric ? linesOf(metric, stat, groupBy) : [];
  const isRate = metric?.isRate || (kind === "histogram" && stat === "rate");
  const showsDurations = kind === "histogram" && stat !== "rate";
  const unitShown = kind === "histogram" && stat === "rate" ? "" : unit;

  function format(value: number) {
    return formatMetric(value, unitShown, isRate);
  }

  return (
    <section aria-label={name} className="h-full overflow-auto">
      <div className="flex min-h-18 flex-wrap items-start gap-x-4 gap-y-2 px-3.5 py-2.5">
        <div className="min-w-0">
          <h2 className="font-mono text-sm font-semibold wrap-anywhere">{name}</h2>
          <p className="text-muted">{description || "No description"}</p>
        </div>
        <MetricControls
          kind={kind}
          keys={metric?.keys ?? []}
          filters={filters}
          onFiltersChange={onFiltersChange}
        />
      </div>
      <div className={isOutdated ? "pending" : ""}>
        {metric && lines.some(({ points }) => points.length > 0) ? (
          <>
            <LineChart
              label={`${name} over time`}
              range={[metric.from, metric.to]}
              step={metric.step}
              lines={lines}
              exemplars={showsDurations ? metric.exemplars : []}
              format={format}
              onSelect={([from, to]: TimeRange) =>
                onFiltersChange({ ...filters, last: undefined, from, to })
              }
              onOpen={({ traceId, spanId }) => onOpenTrace(traceId, spanId)}
            />
            <LineTable>
              <LineRows lines={lines} format={format} />
            </LineTable>
            <p className="flex gap-4 px-3.5 py-2.5 text-muted">
              <Link
                to="/"
                search={{ from: metric.from, to: metric.to }}
                className="text-ink underline"
              >
                Traces from this time
              </Link>
              {metric.groupCount > metric.groups.length && (
                <span>
                  Shows the {metric.groups.length} largest of {metric.groupCount} groups
                </span>
              )}
            </p>
          </>
        ) : metric !== undefined ? (
          <Message title="No measurements in this time">Choose a longer time range.</Message>
        ) : isError ? (
          <Unreachable />
        ) : (
          <ChartSkeleton />
        )}
      </div>
    </section>
  );
}

function LineTable({ children }: { children: ReactNode }) {
  return (
    <DataTable className="min-w-120 border-t border-line">
      <thead>
        <tr>
          <th>Line</th>
          <th className="w-32 text-end">Last</th>
          <th className="w-32 text-end">Average</th>
          <th className="w-32 text-end">Highest</th>
        </tr>
      </thead>
      {children}
    </DataTable>
  );
}

function LineRows({ lines, format }: { lines: Line[]; format: (value: number) => string }) {
  return (
    <tbody>
      {lines.map(({ name, className, points }) => {
        const values = points.map(({ value }) => value);
        const total = values.reduce((sum, value) => sum + value, 0);
        return (
          <tr key={name}>
            <td>
              <span className={cn("flex items-center gap-1.5", className)}>
                <span className="size-2 shrink-0 rounded-xs bg-(--service)" />
                <span className="truncate">{name}</span>
              </span>
            </td>
            {[values.at(-1), total / values.length, Math.max(...values)].map((value, index) => (
              <td key={index} className="text-end">
                {value === undefined || !Number.isFinite(value) ? "–" : format(value)}
              </td>
            ))}
          </tr>
        );
      })}
    </tbody>
  );
}

export function MetricSkeleton() {
  return (
    <div className="h-full overflow-hidden">
      <div className="appear-late flex min-h-18 flex-col gap-2.5 px-3.5 py-3.5" aria-hidden="true">
        <SkeletonBox width={200} height={11} />
        <SkeletonBox width={260} height={9} />
      </div>
      <ChartSkeleton />
    </div>
  );
}

function ChartSkeleton() {
  return (
    <>
      <span role="status" className="sr-only">
        Loading the metric
      </span>
      <div className="appear-late" aria-hidden="true">
        <div className="relative h-72">
          <div className="absolute top-7 inset-e-3.5 bottom-4 inset-s-28 flex flex-col justify-between">
            {SKELETON_GRID_LINES.map((line) => (
              <div key={line} className="relative border-t border-grid">
                <span className="absolute -top-1 inset-e-full me-2">
                  <SkeletonBox width={56} height={8} />
                </span>
              </div>
            ))}
          </div>
        </div>
        <LineTable>
          <SkeletonRows widths={SKELETON_WIDTHS}>
            {(width) => (
              <>
                <SkeletonCell width={width} />
                <SkeletonCell width={60} isNumeric />
                <SkeletonCell width={60} isNumeric />
                <SkeletonCell width={60} isNumeric />
              </>
            )}
          </SkeletonRows>
        </LineTable>
      </div>
    </>
  );
}
