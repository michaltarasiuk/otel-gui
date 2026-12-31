import { ToggleGroup } from "@ui-sdk/react/toggle";
import type { ReactNode } from "react";
import type { Hint } from "../lib/hints.ts";
import type { QuickFilter, QuickFilters } from "../lib/search.ts";
import { useShortcuts } from "../lib/shortcuts.ts";
import { IconButton } from "./icon-button.tsx";
import { TraceHints } from "./trace-hints.tsx";
import { SearchField, Separator, Toolbar, ToolbarToggle } from "./toolbar.tsx";

export const TRACE_VIEWS = ["waterfall", "flame", "operations", "ai"] as const;

export type TraceViewName = (typeof TRACE_VIEWS)[number];

interface TraceToolbarProps {
  hints: Hint[];
  onSelect: (spanId: string) => void;
  view: TraceViewName;
  hasAiCalls: boolean;
  onViewChange: (view: TraceViewName) => void;
  query: string;
  onQueryChange: (query: string) => void;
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

  function toggleFilter(filter: QuickFilter) {
    props.onFiltersChange(
      props.filters.includes(filter)
        ? props.filters.filter((other) => other !== filter)
        : [...props.filters, filter],
    );
  }

  useShortcuts({
    n: () => onStep(1),
    N: () => onStep(-1),
    c: () => toggleFilter("critical"),
    e: () => toggleFilter("errors"),
    s: () => toggleFilter("slowest"),
  });

  return (
    <Toolbar>
      <SearchField
        label="Find spans"
        placeholder="Find in name, service, attributes"
        value={props.query}
        onValueChange={props.onQueryChange}
        onEnter={(_, isShifted) => onStep(isShifted ? -1 : 1)}
      />
      <Separator />
      <ToggleGroup
        multiple
        aria-label="Filters"
        value={props.filters}
        onValueChange={props.onFiltersChange}
        className="flex items-center gap-1.5"
      >
        <ToolbarToggle value="critical" title="Spans that decided how long the trace took">
          Critical path <Count>{filterMatches.critical.size}</Count>
        </ToolbarToggle>
        <ToolbarToggle value="errors">
          Errors <Count>{filterMatches.errors.size}</Count>
        </ToolbarToggle>
        <ToolbarToggle value="slowest" title="By self time">
          Slowest 10% <Count>{filterMatches.slowest.size}</Count>
        </ToolbarToggle>
      </ToggleGroup>
      <TraceHints hints={props.hints} onSelect={props.onSelect} />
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
        {props.view === "waterfall" && (
          <>
            <IconButton icon="expand" label="Expand all" onClick={props.onExpandAll} />
            <IconButton icon="collapse" label="Collapse all" onClick={props.onCollapseAll} />
            <Separator />
          </>
        )}
        <ToggleGroup
          aria-label="View"
          deselectable={false}
          value={[props.view]}
          onValueChange={([view]) => view && props.onViewChange(view)}
          className="flex items-center gap-0.5"
        >
          <ToolbarToggle value="waterfall">Waterfall</ToolbarToggle>
          <ToolbarToggle value="flame">Flame graph</ToolbarToggle>
          <ToolbarToggle value="operations">Operations</ToolbarToggle>
          {props.hasAiCalls && <ToolbarToggle value="ai">AI calls</ToolbarToggle>}
        </ToggleGroup>
      </span>
    </Toolbar>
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

function Count({ children }: { children: ReactNode }) {
  return <span className="font-normal text-muted">{children}</span>;
}
