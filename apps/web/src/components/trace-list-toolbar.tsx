import { ToggleGroup } from "@ui-sdk/react/toggle";
import { useShortcuts } from "../lib/shortcuts.ts";
import type { TraceFilters } from "../lib/trace-filters.ts";
import { ClearData } from "./clear-data.tsx";
import { SavedViews } from "./saved-views.tsx";
import { TimeRangeToggle } from "./time-range-toggle.tsx";
import { Field, SearchField, Separator, Toolbar, ToolbarToggle } from "./toolbar.tsx";

interface TraceListToolbarProps {
  filters: TraceFilters;
  onFiltersChange: (filters: TraceFilters) => void;
  isPaused: boolean;
  newCount: number;
  onPausedChange: (isPaused: boolean) => void;
}

export function TraceListToolbar(props: TraceListToolbarProps) {
  const { filters, onFiltersChange, isPaused, newCount, onPausedChange } = props;
  const { query = "", errors = false, longerThan } = filters;

  function setErrors(pressed: boolean) {
    onFiltersChange({ ...filters, errors: pressed || undefined });
  }

  useShortcuts({ e: () => setErrors(!errors), p: () => onPausedChange(!isPaused) });

  return (
    <Toolbar>
      <SearchField
        label="Find traces"
        placeholder="Find by name, service or key=value"
        value={query}
        onValueChange={(value) => onFiltersChange({ ...filters, query: value || undefined })}
        onEnter={(input) => input.blur()}
      />
      <Separator />
      <ToolbarToggle pressed={errors} onPressedChange={setErrors}>
        With errors
      </ToolbarToggle>
      <ToolbarToggle
        pressed={filters.pinned ?? false}
        onPressedChange={(isPressed) =>
          onFiltersChange({ ...filters, pinned: isPressed || undefined })
        }
        title="Traces you pinned"
      >
        Pinned
      </ToolbarToggle>
      <Field>
        Longer than
        <input
          inputMode="numeric"
          maxLength={9}
          placeholder="0"
          value={longerThan ?? ""}
          onChange={(event) => {
            const digits = event.target.value.replaceAll(/\D/g, "");
            onFiltersChange({
              ...filters,
              longerThan: digits === "" ? undefined : Number(digits),
            });
          }}
          className="w-14 bg-transparent text-right text-ink tabular-nums outline-none"
        />
        ms
      </Field>
      <Separator />
      <ToggleGroup
        aria-label="Chart"
        deselectable={false}
        value={[filters.chart ?? "count"]}
        onValueChange={([chart]) =>
          onFiltersChange({ ...filters, chart: chart === "duration" ? chart : undefined })
        }
        className="flex items-center gap-0.5"
      >
        <ToolbarToggle value="count" title="How many traces started over time">
          Count
        </ToolbarToggle>
        <ToolbarToggle value="duration" title="How long each trace took">
          Duration
        </ToolbarToggle>
      </ToggleGroup>
      <span role="status" className="ml-auto min-w-14 text-right text-muted tabular-nums">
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
      />
      <Separator />
      <SavedViews filters={filters} onFiltersChange={onFiltersChange} />
      <ClearData onCleared={() => onPausedChange(false)} />
    </Toolbar>
  );
}
