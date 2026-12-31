import { useQuery } from "@tanstack/react-query";
import { ToggleGroup } from "@ui-sdk/react/toggle";
import { differs } from "../lib/draft-filters.ts";
import type { LogFilters, LogLevel } from "../lib/log-filters.ts";
import { servicesQuery } from "../lib/queries.ts";
import { useShortcuts } from "../lib/shortcuts.ts";
import { ClearData } from "./clear-data.tsx";
import { TimeRangeToggle } from "./time-range-toggle.tsx";
import { Field, SearchField, Separator, Toolbar, ToolbarToggle } from "./toolbar.tsx";

interface LogToolbarProps {
  filters: LogFilters;
  shownFilters?: LogFilters;
  onFiltersChange: (filters: LogFilters) => void;
  isPaused: boolean;
  newCount: number;
  onPausedChange: (isPaused: boolean) => void;
}

const ALL = "all";

export function LogToolbar(props: LogToolbarProps) {
  const { filters, shownFilters, onFiltersChange, isPaused, newCount, onPausedChange } = props;
  const { query = "", level, service = "" } = filters;
  const { data: services = [] } = useQuery(servicesQuery());

  function isPending(...names: (keyof LogFilters)[]) {
    return differs(names, filters, shownFilters);
  }

  function setLevel(name: LogLevel | undefined) {
    onFiltersChange({ ...filters, level: name });
  }

  useShortcuts({
    e: () => setLevel(level === "error" ? undefined : "error"),
    g: () => onFiltersChange({ ...filters, similar: !filters.similar || undefined }),
    p: () => onPausedChange(!isPaused),
  });

  return (
    <Toolbar>
      <SearchField
        label="Find logs"
        placeholder="Text, trace ID or key=value"
        value={query}
        onValueChange={(value) => onFiltersChange({ ...filters, query: value || undefined })}
        onEnter={(input) => input.blur()}
        isPending={isPending("query")}
      />
      <Separator />
      <ToggleGroup<LogLevel | typeof ALL>
        aria-label="Level"
        deselectable={false}
        value={[level ?? ALL]}
        onValueChange={([name]) => setLevel(name === ALL ? undefined : name)}
        className="flex items-center gap-0.5"
      >
        <ToolbarToggle value={ALL} isPending={level === undefined && isPending("level")}>
          All levels
        </ToolbarToggle>
        <ToolbarToggle
          value="info"
          title="Info and more severe"
          isPending={level === "info" && isPending("level")}
        >
          Info
        </ToolbarToggle>
        <ToolbarToggle
          value="warning"
          title="Warnings and more severe"
          isPending={level === "warning" && isPending("level")}
        >
          Warnings
        </ToolbarToggle>
        <ToolbarToggle value="error" isPending={level === "error" && isPending("level")}>
          Errors
        </ToolbarToggle>
      </ToggleGroup>
      <Separator />
      <Field className={isPending("service") ? "pending" : ""}>
        <select
          aria-label="Service"
          value={service}
          onChange={(event) =>
            onFiltersChange({ ...filters, service: event.target.value || undefined })
          }
          className="max-w-36 bg-transparent text-ink outline-none"
        >
          <option value="">All services</option>
          {[...new Set([...services, ...(service ? [service] : [])])].map((name) => (
            <option key={name}>{name}</option>
          ))}
        </select>
      </Field>
      <ToolbarToggle
        pressed={filters.similar ?? false}
        onPressedChange={(isPressed) =>
          onFiltersChange({ ...filters, similar: isPressed || undefined })
        }
        title="One row for messages that differ in numbers, IDs and quoted text only (g)"
      >
        Group similar
      </ToolbarToggle>
      <span role="status" className="ms-auto min-w-14 text-end text-muted tabular-nums">
        {isPaused && `${newCount} new`}
      </span>
      <ToolbarToggle
        pressed={isPaused}
        onPressedChange={onPausedChange}
        title="Stop the list from changing (p)"
      >
        Pause
      </ToolbarToggle>
      <Separator />
      <TimeRangeToggle
        value={filters}
        onChange={(window) => onFiltersChange({ ...filters, ...window })}
        isPending={isPending("last", "from", "to")}
      />
      <Separator />
      <ClearData onCleared={() => onPausedChange(false)} />
    </Toolbar>
  );
}
