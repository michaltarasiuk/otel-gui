import { Toggle, ToggleGroup } from "@ui-sdk/react/toggle";
import { useRef } from "react";
import type { ComponentProps, ReactNode } from "react";
import type { QuickFilter, QuickFilters } from "../lib/search.ts";
import { useShortcuts } from "../lib/shortcuts.ts";
import { IconButton } from "./icon-button.tsx";
import { Icon } from "./icon.tsx";
import { SteadyText } from "./steady-text.tsx";

interface TraceToolbarProps {
  query: string;
  onQueryChange: (query: string) => void;
  showCritical: boolean;
  onShowCriticalChange: (show: boolean) => void;
  filters: QuickFilter[];
  onFiltersChange: (filters: QuickFilter[]) => void;
  filterMatches: QuickFilters;
  matchCount: number | null;
  matchPosition: number;
  onStep: (step: 1 | -1) => void;
  hideOthers: boolean;
  onHideOthersChange: (hide: boolean) => void;
  isZoomed: boolean;
  onResetZoom: () => void;
  onExpandAll: () => void;
  onCollapseAll: () => void;
}

export function TraceToolbar(props: TraceToolbarProps) {
  const { filterMatches, matchCount, matchPosition, onStep } = props;
  const search = useRef<HTMLInputElement>(null);

  function toggleFilter(filter: QuickFilter) {
    props.onFiltersChange(
      props.filters.includes(filter)
        ? props.filters.filter((other) => other !== filter)
        : [...props.filters, filter],
    );
  }

  useShortcuts({
    "/": () => search.current?.select(),
    n: () => onStep(1),
    N: () => onStep(-1),
    c: () => props.onShowCriticalChange(!props.showCritical),
    e: () => toggleFilter("errors"),
    s: () => toggleFilter("slowest"),
  });

  return (
    <div className="flex min-h-9.5 shrink-0 flex-wrap items-center gap-x-1.5 gap-y-1 border-b border-line px-2.5 py-1.25">
      <label className="flex h-6.5 min-w-0 basis-75 items-center gap-1.5 rounded-md border border-field px-2 text-muted focus-within:outline-2 focus-within:-outline-offset-1 focus-within:outline-focus">
        <Icon name="find" size={14} />
        <input
          ref={search}
          type="search"
          aria-label="Find spans"
          placeholder="Find in name, service, attributes"
          value={props.query}
          onChange={(event) => props.onQueryChange(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              onStep(event.shiftKey ? -1 : 1);
            } else if (event.key === "Escape") {
              event.preventDefault();
              if (props.query === "") event.currentTarget.blur();
              props.onQueryChange("");
            }
          }}
          className="min-w-0 flex-1 bg-transparent text-ink outline-none"
        />
      </label>
      <Separator />
      <ToolbarToggle
        pressed={props.showCritical}
        onPressedChange={props.onShowCriticalChange}
        title="Underline the time that decided how long the trace took"
      >
        Critical path
      </ToolbarToggle>
      <ToggleGroup
        multiple
        aria-label="Filters"
        value={props.filters}
        onValueChange={props.onFiltersChange}
        className="flex items-center gap-1.5"
      >
        <ToolbarToggle value="errors">
          Errors <Count>{filterMatches.errors.size}</Count>
        </ToolbarToggle>
        <ToolbarToggle value="slowest" title="By self time">
          Slowest 10% <Count>{filterMatches.slowest.size}</Count>
        </ToolbarToggle>
      </ToggleGroup>
      {matchCount !== null && (
        <>
          <Separator />
          <span role="status" className="min-w-18 text-muted tabular-nums">
            {matchLabel(matchCount, matchPosition)}
          </span>
          <span className="flex">
            <IconButton icon="chevronUp" label="Previous match" onClick={() => onStep(-1)} />
            <IconButton icon="chevronDown" label="Next match" onClick={() => onStep(1)} />
          </span>
          <ToolbarToggle pressed={props.hideOthers} onPressedChange={props.onHideOthersChange}>
            Hide others
          </ToolbarToggle>
        </>
      )}
      <span className="ml-auto flex items-center gap-0.5">
        {props.isZoomed && (
          <button
            type="button"
            onClick={props.onResetZoom}
            className="h-6.5 cursor-default rounded-md px-2.25 whitespace-nowrap hover:bg-hover"
          >
            Reset zoom
          </button>
        )}
        <IconButton icon="expand" label="Expand all" onClick={props.onExpandAll} />
        <IconButton icon="collapse" label="Collapse all" onClick={props.onCollapseAll} />
      </span>
    </div>
  );
}

interface ToolbarToggleProps extends ComponentProps<typeof Toggle> {
  children: ReactNode;
}

function ToolbarToggle({ children, ...props }: ToolbarToggleProps) {
  return (
    <Toggle
      {...props}
      className="h-6.5 cursor-default rounded-md px-2.25 whitespace-nowrap hover:bg-hover data-pressed:bg-selected data-pressed:font-medium"
    >
      <SteadyText>{children}</SteadyText>
    </Toggle>
  );
}

function matchLabel(count: number, position: number) {
  if (count === 0) {
    return "No matches";
  } else if (position === 0) {
    return count === 1 ? "1 match" : `${count} matches`;
  } else {
    return `${position} of ${count}`;
  }
}

function Separator() {
  return <span className="h-4 w-px bg-line" />;
}

function Count({ children }: { children: ReactNode }) {
  return <span className="font-normal text-muted">{children}</span>;
}
