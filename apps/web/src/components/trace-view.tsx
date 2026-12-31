import { Resizable, ResizableHandle, ResizablePanel } from "@ui-sdk/react/resizable";
import { useDeferredValue, useMemo, useState } from "react";
import { aiCallsOf } from "../lib/ai-calls.ts";
import { findHints } from "../lib/hints.ts";
import { MIN_RANGE_MS, rangeAround, zoomRange } from "../lib/range.ts";
import type { TimeRange } from "../lib/range.ts";
import { branchesOf, findRow, reveal } from "../lib/rows.ts";
import {
  findSpans,
  pruneRows,
  quickFilters,
  rowsAbove,
  rowsInOrder,
  searchTexts,
} from "../lib/search.ts";
import type { QuickFilter } from "../lib/search.ts";
import type { SeparatedTraces } from "../lib/queries.ts";
import { useShortcuts } from "../lib/shortcuts.ts";
import type { SpanTree } from "../lib/span-tree.ts";
import { GroupDetails, SpanDetails } from "./span-details.tsx";
import { TraceAiCalls } from "./trace-ai-calls.tsx";
import { TraceOverview } from "./trace-overview.tsx";
import { TraceFlame } from "./trace-flame.tsx";
import { TraceOperations } from "./trace-operations.tsx";
import { TraceToolbar } from "./trace-toolbar.tsx";
import type { TraceViewName } from "./trace-toolbar.tsx";
import { TraceWaterfall } from "./trace-waterfall.tsx";

const KEY_ZOOM = 0.8;

interface TraceViewProps {
  tree: SpanTree;
  separated?: SeparatedTraces;
  selected: string | null;
  onSelect: (value: string | null) => void;
  view: TraceViewName;
  onViewChange: (view: TraceViewName) => void;
}

export function TraceView(props: TraceViewProps) {
  const { tree, separated, selected, onSelect, view, onViewChange } = props;
  const [toggled, setToggled] = useState(() => reveal(findRow(tree, selected), new Set()));
  const [revealed, setRevealed] = useState(selected);
  const [query, setQuery] = useState("");
  const [filters, setFilters] = useState<QuickFilter[]>([]);
  const [hideOthers, setHideOthers] = useState(false);
  const [zoom, setZoom] = useState<TimeRange | null>(null);

  const selectedRow = findRow(tree, selected);
  const Details = selectedRow?.isGroup ? GroupDetails : SpanDetails;

  if (revealed !== selected) {
    setRevealed(selected);
    setToggled(reveal(selectedRow, toggled));
  }

  const full: TimeRange = [0, tree.duration || MIN_RANGE_MS];
  const searched = useDeferredValue(query.trim());
  const hints = useMemo(() => findHints(tree, separated), [tree, separated]);
  const aiCalls = useMemo(() => aiCallsOf(tree.nodes.values()), [tree]);
  const filterMatches = useMemo(() => quickFilters(tree), [tree]);
  const isSearching = searched !== "";
  const texts = useMemo(() => (isSearching ? searchTexts(tree) : null), [tree, isSearching]);

  const matches = useMemo(() => {
    const sets = filters.map((filter) => filterMatches[filter]);
    if (texts) sets.push(findSpans(texts, searched));
    if (sets.length === 0) return null;
    return new Set(
      rowsInOrder(tree.roots).filter((node) => !node.isGroup && sets.every((set) => set.has(node))),
    );
  }, [tree, texts, searched, filters, filterMatches]);
  const aboveMatches = matches && rowsAbove(matches);
  const roots =
    hideOthers && matches && aboveMatches
      ? pruneRows(tree.roots, matches.union(aboveMatches))
      : tree.roots;

  const matchList = [...(matches ?? [])];
  const matchIndex = matchList.findIndex(({ value }) => value === selected);

  function stepToMatch(step: 1 | -1) {
    const from = matchIndex === -1 && step === -1 ? 0 : matchIndex;
    const match = matchList.at((from + step) % matchList.length);
    if (match) onSelect(match.value);
  }

  function changeRange(range: TimeRange) {
    setZoom(range[0] <= full[0] && range[1] >= full[1] ? null : range);
  }

  function zoomBy(factor: number) {
    changeRange(zoomRange(zoom ?? full, factor, 0.5, full));
  }

  useShortcuts({
    "+": () => zoomBy(KEY_ZOOM),
    "=": () => zoomBy(KEY_ZOOM),
    "-": () => zoomBy(1 / KEY_ZOOM),
    "0": () => setZoom(null),
    f: () => selectedRow && changeRange(rangeAround([selectedRow.start, selectedRow.end], full)),
    Escape: () => (selected === null ? setZoom(null) : onSelect(null)),
  });

  return (
    <div className="flex h-full flex-col">
      <TraceOverview tree={tree} full={full} range={zoom ?? full} onRangeChange={changeRange} />
      <TraceToolbar
        hints={hints}
        onSelect={onSelect}
        view={view}
        hasAiCalls={aiCalls.length > 0 || view === "ai"}
        onViewChange={onViewChange}
        query={query}
        onQueryChange={setQuery}
        filters={filters}
        onFiltersChange={setFilters}
        filterMatches={filterMatches}
        matchCount={matches && matches.size}
        matchPosition={matchIndex + 1}
        onStep={stepToMatch}
        hideOthers={hideOthers}
        onHideOthersChange={setHideOthers}
        isZoomed={zoom !== null}
        onResetZoom={() => setZoom(null)}
        onExpandAll={() => setToggled(new Set(tree.groups.keys()))}
        onCollapseAll={() => {
          const spans = branchesOf(tree).filter(({ isGroup }) => !isGroup);
          setToggled(new Set(spans.map(({ value }) => value)));
        }}
      />
      <Resizable autoSaveId="trace-details" className="min-h-0 flex-1">
        <ResizablePanel id="waterfall" minSize="320px" className="min-w-0">
          {view === "flame" ? (
            <TraceFlame
              roots={roots}
              matches={matches}
              full={full}
              range={zoom ?? full}
              onRangeChange={changeRange}
              selected={selected}
              onSelect={onSelect}
            />
          ) : view === "operations" ? (
            <TraceOperations
              nodes={matches ? matchList : [...tree.nodes.values()]}
              selected={selectedRow}
              onSelect={onSelect}
            />
          ) : view === "ai" ? (
            <TraceAiCalls
              calls={matches ? aiCalls.filter(({ node }) => matches.has(node)) : aiCalls}
              selected={selected}
              onSelect={onSelect}
            />
          ) : (
            <TraceWaterfall
              tree={tree}
              roots={roots}
              matches={matches}
              aboveMatches={aboveMatches}
              full={full}
              range={zoom ?? full}
              onRangeChange={changeRange}
              selected={selected}
              onSelect={onSelect}
              toggled={toggled}
              onToggledChange={setToggled}
            />
          )}
        </ResizablePanel>
        {selectedRow && (
          <>
            <ResizableHandle
              aria-label="Resize details"
              className="w-px bg-line focus-visible:bg-focus data-dragging:bg-focus data-hovering:bg-focus"
            />
            <ResizablePanel id="details" defaultSize="392px" minSize="280px" className="min-w-0">
              <Details key={selectedRow.value} node={selectedRow} onClose={() => onSelect(null)} />
            </ResizablePanel>
          </>
        )}
      </Resizable>
    </div>
  );
}
