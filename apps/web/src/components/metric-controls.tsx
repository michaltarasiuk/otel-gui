import { ToggleGroup } from "@ui-sdk/react/toggle";
import type { MetricFilters, MetricStat } from "../lib/metric-filters.ts";
import type { MetricSummary } from "../lib/queries.ts";
import { Field, ToolbarToggle } from "./toolbar.tsx";

interface MetricControlsProps {
  kind: MetricSummary["kind"];
  keys: string[];
  filters: MetricFilters;
  onFiltersChange: (filters: MetricFilters) => void;
}

export function MetricControls({ kind, keys, filters, onFiltersChange }: MetricControlsProps) {
  const { groupBy, stat = "percentiles" } = filters;
  const known = groupBy === undefined || keys.includes(groupBy) ? keys : [groupBy, ...keys];

  return (
    <div className="ml-auto flex flex-wrap items-center gap-1.5">
      {kind === "histogram" && (
        <ToggleGroup<MetricStat>
          aria-label="Shown value"
          deselectable={false}
          value={[stat]}
          onValueChange={([name]) =>
            onFiltersChange({ ...filters, stat: name === "percentiles" ? undefined : name })
          }
          className="flex items-center gap-0.5"
        >
          <ToolbarToggle value="percentiles">
            {groupBy === undefined ? "Percentiles" : "95th percentile"}
          </ToolbarToggle>
          <ToolbarToggle value="average">Average</ToolbarToggle>
          <ToolbarToggle value="rate">Per second</ToolbarToggle>
        </ToggleGroup>
      )}
      <Field>
        Split by
        <select
          value={groupBy ?? ""}
          onChange={(event) =>
            onFiltersChange({ ...filters, groupBy: event.target.value || undefined })
          }
          className="max-w-44 bg-transparent text-ink outline-none"
        >
          <option value="">nothing</option>
          {known.map((key) => (
            <option key={key}>{key}</option>
          ))}
        </select>
      </Field>
    </div>
  );
}
