import { useShortcuts } from "../lib/shortcuts.ts";
import type { TraceFilters } from "../lib/trace-filters.ts";
import { ClearTraces } from "./clear-traces.tsx";
import { TimeRangeToggle } from "./time-range-toggle.tsx";
import { Field, SearchField, Separator, Toolbar, ToolbarToggle } from "./toolbar.tsx";

interface TraceListToolbarProps {
  filters: TraceFilters;
  onFiltersChange: (filters: TraceFilters) => void;
}

export function TraceListToolbar({ filters, onFiltersChange }: TraceListToolbarProps) {
  const { query = "", errors = false, longerThan } = filters;

  function setErrors(pressed: boolean) {
    onFiltersChange({ ...filters, errors: pressed || undefined });
  }

  useShortcuts({ e: () => setErrors(!errors) });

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
      <span className="ml-auto" />
      <TimeRangeToggle
        value={filters}
        onChange={(window) => onFiltersChange({ ...filters, ...window })}
      />
      <Separator />
      <ClearTraces />
    </Toolbar>
  );
}
