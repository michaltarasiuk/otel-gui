import { Toggle, ToggleGroup } from "@ui-sdk/react/toggle";
import type { ReactNode } from "react";
import type { QuickFilter, QuickFilters } from "../lib/search.ts";
import { IconButton } from "./icon-button.tsx";
import { Icon } from "./icon.tsx";

interface TraceToolbarProps {
  query: string;
  onQueryChange: (query: string) => void;
  showCritical: boolean;
  onShowCriticalChange: (show: boolean) => void;
  filters: QuickFilter[];
  onFiltersChange: (filters: QuickFilter[]) => void;
  filterMatches: QuickFilters;
  /** Null while nothing is searched for or filtered. */
  matchCount: number | null;
  /** Counted from 1, or 0 when the selected span isn't a match. */
  matchPosition: number;
  onStep: (step: 1 | -1) => void;
  hideOthers: boolean;
  onHideOthersChange: (hide: boolean) => void;
  isZoomed: boolean;
  onResetZoom: () => void;
  onExpandAll: () => void;
  onCollapseAll: () => void;
}

const BUTTON =
  "h-6.5 cursor-default rounded-[5px] px-2.25 whitespace-nowrap hover:bg-hover data-pressed:bg-selected data-pressed:font-medium";

export function TraceToolbar(props: TraceToolbarProps) {
  const { filterMatches, matchCount, matchPosition, onStep } = props;

  return (
    <div className="flex min-h-9.5 shrink-0 flex-wrap items-center gap-x-1.5 gap-y-1 border-b border-line px-2.5 py-1.25">
      <label className="flex h-6.5 min-w-0 flex-[0_1_300px] items-center gap-1.5 rounded-[5px] border border-[#cfcbc4] px-2 text-muted focus-within:outline-2 focus-within:-outline-offset-1 focus-within:outline-focus">
        <Icon name="find" size={14} />
        <input
          type="search"
          aria-label="Find spans"
          placeholder="Find in name, service, attributes"
          value={props.query}
          onChange={(event) => props.onQueryChange(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") onStep(event.shiftKey ? -1 : 1);
          }}
          className="min-w-0 flex-1 bg-transparent text-ink outline-none"
        />
      </label>
      <Separator />
      <Toggle
        pressed={props.showCritical}
        onPressedChange={props.onShowCriticalChange}
        title="Underline the time that decided how long the trace took"
        className={BUTTON}
      >
        Critical path
      </Toggle>
      <ToggleGroup
        multiple
        aria-label="Filters"
        value={props.filters}
        onValueChange={props.onFiltersChange}
        className="flex items-center gap-1.5"
      >
        <Toggle value="errors" className={BUTTON}>
          Errors <Count>{filterMatches.errors.size}</Count>
        </Toggle>
        <Toggle value="slowest" title="By self time" className={BUTTON}>
          Slowest 10% <Count>{filterMatches.slowest.size}</Count>
        </Toggle>
      </ToggleGroup>
      {matchCount !== null && (
        <>
          <Separator />
          <span role="status" className="text-muted tabular-nums">
            {matchLabel(matchCount, matchPosition)}
          </span>
          <span className="flex">
            <IconButton icon="chevronUp" label="Previous match" onClick={() => onStep(-1)} />
            <IconButton icon="chevronDown" label="Next match" onClick={() => onStep(1)} />
          </span>
          <Toggle
            pressed={props.hideOthers}
            onPressedChange={props.onHideOthersChange}
            className={BUTTON}
          >
            Hide others
          </Toggle>
        </>
      )}
      <span className="ml-auto flex items-center gap-0.5">
        {props.isZoomed && (
          <button type="button" onClick={props.onResetZoom} className={BUTTON}>
            Reset zoom
          </button>
        )}
        <IconButton icon="expand" label="Expand all" onClick={props.onExpandAll} />
        <IconButton icon="collapse" label="Collapse all" onClick={props.onCollapseAll} />
      </span>
    </div>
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
