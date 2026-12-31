import {
  visibleWaterfallRows,
  Waterfall,
  WaterfallAxis,
  WaterfallBar,
  WaterfallCell,
  WaterfallColumnHeader,
  WaterfallHeaderRow,
  WaterfallIndicator,
  WaterfallRow,
  WaterfallRowHeader,
  WaterfallTick,
} from "@ui-sdk/react/waterfall";
import { SkeletonBox } from "skullet/react";
import { useEffect, useMemo, useRef, useState } from "react";
import { errorLabel } from "../lib/attributes.ts";
import { subtreeSections } from "../lib/critical-path.ts";
import type { TimeSection } from "../lib/critical-path.ts";
import { formatDuration } from "../lib/format.ts";
import { ancestorsOf, branchesOf, findRow, isOpen } from "../lib/rows.ts";
import { serviceClass } from "../lib/services.ts";
import type { SpanNode, SpanTree } from "../lib/span-tree.ts";
import { timeTicks } from "../lib/ticks.ts";
import { IconButton } from "./icon-button.tsx";
import { Icon } from "./icon.tsx";
import { ServiceName } from "./service-name.tsx";

interface TraceWaterfallProps {
  tree: SpanTree;
  selected: string | null;
  onSelect: (spanId: string | null) => void;
  toggled: Set<string>;
  onToggledChange: (toggled: Set<string>) => void;
}

const ROW_HEIGHT = 27;
const OVERSCAN_ROWS = 8;
// Shorter critical sections would only be specks, unless they fill the whole span.
const MIN_CRITICAL_SHARE = 0.02;
const MIN_RANGE_MS = 0.001;
const MAX_TICK_STEPS = 7;
// A label further right than this would be cut off.
const LAST_LABEL_AT = 0.94;
const COLUMNS = "grid min-w-195 grid-cols-[300px_96px_76px_minmax(0,1fr)]";
const HEADER = `${COLUMNS} sticky top-0 z-10 h-[27px] items-center border-b border-line bg-white text-small text-muted`;
const TIMELINE = "relative mr-3.5 h-full border-l border-line";
const SKELETON_ROWS = [
  { level: 0, name: 90, start: 0, size: 100 },
  { level: 1, name: 80, start: 1, size: 12 },
  { level: 1, name: 60, start: 13, size: 74 },
  { level: 2, name: 100, start: 14, size: 10 },
  { level: 2, name: 85, start: 24, size: 32 },
  { level: 3, name: 70, start: 26, size: 20 },
  { level: 3, name: 95, start: 46, size: 9 },
  { level: 2, name: 110, start: 57, size: 29 },
  { level: 3, name: 75, start: 58, size: 27 },
  { level: 1, name: 65, start: 88, size: 11 },
];

export function TraceWaterfall({
  tree,
  selected,
  onSelect,
  toggled,
  onToggledChange,
}: TraceWaterfallProps) {
  const [hovered, setHovered] = useState<string | null>(null);
  const [focused, setFocused] = useState<string | null>(null);
  const branches = useMemo(() => branchesOf(tree), [tree]);
  const expanded = useMemo(
    () => branches.filter((branch) => isOpen(branch, toggled)).map(({ value }) => value),
    [branches, toggled],
  );
  const rows = useMemo(() => visibleWaterfallRows(tree.roots, expanded), [tree, expanded]);
  const { scroller, firstRow, lastRow, showRow } = useVisibleRows(rows.length);

  // Follows the selection, but not the rows that open and close around it.
  const shown = useRef<string | null>(null);
  useEffect(() => {
    if (shown.current === selected) return;
    shown.current = selected;
    const row = rows.findIndex(({ item }) => item.value === selected);
    if (row >= 0) showRow(row);
  }, [rows, selected, showRow]);

  const range: [number, number] = [0, tree.duration || MIN_RANGE_MS];
  const ticks = timeTicks(range, MAX_TICK_STEPS);
  const hoveredParents = ancestorsOf(findRow(tree, hovered));
  // The focused row stays rendered when scrolled away, or the keyboard would lose its place.
  const renderedRows = rows.filter(
    ({ item, index }) => (index >= firstRow && index < lastRow) || item.value === focused,
  );

  return (
    <div ref={scroller} className="h-full overflow-auto">
      <Waterfall
        aria-label="Spans"
        aria-rowcount={rows.length}
        items={tree.roots}
        range={range}
        value={selected}
        onValueChange={onSelect}
        expanded={expanded}
        onExpandedChange={(next) => {
          const open = new Set(next);
          const changed = branches.filter((branch) => branch.isGroup === open.has(branch.value));
          onToggledChange(new Set(changed.map(({ value }) => value)));
        }}
        onHighlight={(_value, { index }) => showRow(index)}
        className="relative min-w-195"
        style={{ height: (rows.length + 1) * ROW_HEIGHT }}
        onMouseLeave={() => setHovered(null)}
      >
        <WaterfallHeaderRow className={HEADER}>
          <WaterfallColumnHeader className="flex items-center ps-7.75 pe-1">
            Span
            <span className="ml-auto flex">
              <IconButton
                icon="expand"
                label="Expand all"
                onClick={() => onToggledChange(new Set(tree.groups.keys()))}
              />
              <IconButton
                icon="collapse"
                label="Collapse all"
                onClick={() => {
                  const spans = branches.filter(({ isGroup }) => !isGroup);
                  onToggledChange(new Set(spans.map(({ value }) => value)));
                }}
              />
            </span>
          </WaterfallColumnHeader>
          <WaterfallColumnHeader>Service</WaterfallColumnHeader>
          <WaterfallColumnHeader className="pe-3.5 text-right">Duration</WaterfallColumnHeader>
          <WaterfallColumnHeader aria-label="Timeline" className={TIMELINE}>
            <WaterfallAxis className="relative h-full overflow-hidden tabular-nums">
              {ticks.map(({ time, label }) => (
                <WaterfallTick
                  key={time}
                  time={time}
                  className="absolute start-(--waterfall-tick) ps-1.25 leading-[26px] whitespace-nowrap"
                >
                  {time < range[1] * LAST_LABEL_AT ? label : <span />}
                </WaterfallTick>
              ))}
            </WaterfallAxis>
          </WaterfallColumnHeader>
        </WaterfallHeaderRow>
        <WaterfallAxis className="pointer-events-none absolute top-[27px] right-3.5 bottom-0 left-[473px]">
          {ticks.map(({ time }) => (
            <WaterfallTick
              key={time}
              time={time}
              className="absolute inset-y-0 start-(--waterfall-tick) w-px"
            >
              <div className="h-full bg-grid" />
            </WaterfallTick>
          ))}
        </WaterfallAxis>
        {renderedRows.map(({ item, index }) => {
          const node = findRow(tree, item.value);
          return (
            node && (
              <SpanRow
                key={node.value}
                node={node}
                index={index}
                range={range}
                criticalSections={
                  node.isGroup || !isOpen(node, toggled)
                    ? subtreeSections(tree.criticalPath, node)
                    : (tree.criticalPath.get(node.value) ?? [])
                }
                isHoveredParent={hoveredParents.includes(node)}
                onHover={setHovered}
                onFocus={setFocused}
              />
            )
          );
        })}
      </Waterfall>
    </div>
  );
}

interface SpanRowProps {
  node: SpanNode;
  index: number;
  range: [number, number];
  criticalSections: TimeSection[];
  isHoveredParent: boolean;
  onHover: (spanId: string) => void;
  onFocus: (spanId: string) => void;
}

function SpanRow({
  node,
  index,
  range,
  criticalSections,
  isHoveredParent,
  onHover,
  onFocus,
}: SpanRowProps) {
  const { value, label, start, end, duration, span, children, events, isGroup } = node;
  const error = errorLabel(span);
  const rangeSize = range[1] - range[0];

  return (
    <WaterfallRow
      value={value}
      aria-rowindex={index + 1}
      title={`Starts at ${formatDuration(start)}, takes ${formatDuration(duration)}, self time ${formatDuration(node.selfTime)}`}
      onMouseEnter={() => onHover(value)}
      onFocus={() => onFocus(value)}
      className={`${COLUMNS} absolute inset-x-0 h-[27px] cursor-default items-center hover:bg-hover/70 data-selected:bg-selected ${isHoveredParent ? "bg-hover/70" : ""}`}
      style={{ top: (index + 1) * ROW_HEIGHT }}
    >
      <WaterfallRowHeader className="relative flex h-full min-w-0 items-center gap-1 ps-[calc(11px+(var(--waterfall-level)-1)*14px)] pe-2 data-selected:font-semibold">
        <TreeGuides />
        {children ? (
          <WaterfallIndicator className="group relative flex size-4 shrink-0 cursor-pointer items-center justify-center text-muted hover:text-ink">
            <span className="transition-transform group-data-expanded:rotate-90 motion-reduce:transition-none">
              <Icon name="chevronRight" />
            </span>
          </WaterfallIndicator>
        ) : (
          <span className="w-4 shrink-0" />
        )}
        <span className="truncate">{label}</span>
        {isGroup && <span className="shrink-0 font-normal text-muted">×{children?.length}</span>}
        {node.hasMissingParent && (
          <span className="shrink-0 font-normal text-muted">(missing parent)</span>
        )}
        {error && (
          <span className="text-error-ink" role="img" aria-label="Error">
            <Icon name="error" size={14} />
          </span>
        )}
      </WaterfallRowHeader>
      <WaterfallCell className="min-w-0 pe-2 text-muted">
        <ServiceName service={span.service} />
      </WaterfallCell>
      <WaterfallCell className="pe-3.5 text-right tabular-nums">
        {formatDuration(duration)}
      </WaterfallCell>
      <WaterfallBar
        className={`${TIMELINE} ${error ? "service-error" : serviceClass(span.service)}`}
      >
        <div className="absolute top-1 left-(--waterfall-start) flex h-[15px] w-(--waterfall-size) min-w-[3px] overflow-hidden rounded-[3px] border border-(--service) bg-(--service-soft)">
          {error && (
            <span className="ps-1.25 text-[11px] leading-[13px] font-medium whitespace-nowrap text-error-ink">
              {error}
            </span>
          )}
        </div>
        {events.map(({ name, time }, eventIndex) => (
          <span
            key={eventIndex}
            title={`${name} at ${formatDuration(time)}`}
            data-event={name}
            className="absolute top-[8px] -ml-[3.5px] size-[7px] rotate-45 border bg-white border-(--service)"
            style={{ left: `${((time - range[0]) / rangeSize) * 100}%` }}
          />
        ))}
        {criticalSections
          .filter(
            (section) =>
              section.end - section.start >= rangeSize * MIN_CRITICAL_SHARE ||
              (section.start <= start && section.end >= end),
          )
          .map((section) => (
            <div
              key={section.start}
              data-critical=""
              className="absolute top-[21px] h-0.5 min-w-0.5 bg-(--service)"
              style={{
                left: `${((section.start - range[0]) / rangeSize) * 100}%`,
                width: `${((section.end - section.start) / rangeSize) * 100}%`,
              }}
            />
          ))}
      </WaterfallBar>
    </WaterfallRow>
  );
}

export function WaterfallSkeleton() {
  return (
    <div className="appear-late overflow-hidden" aria-hidden="true">
      <div className={HEADER}>
        <div className="ps-7.75">Span</div>
        <div>Service</div>
        <div className="pe-3.5 text-right">Duration</div>
        <div className={TIMELINE} />
      </div>
      {SKELETON_ROWS.map(({ level, name, start, size }) => (
        <div key={name} className={`${COLUMNS} h-[27px] items-center`}>
          <div style={{ paddingLeft: 31 + level * 14 }}>
            <SkeletonBox width={name} height={9} />
          </div>
          <SkeletonBox width={54} height={9} />
          <SkeletonBox width={42} height={9} className="mr-3.5 ml-auto" />
          <div className={`${TIMELINE} flex items-center`}>
            <div style={{ marginLeft: `${start}%`, width: `${size}%` }}>
              <SkeletonBox width="100%" height={13} />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

/** One faint vertical line for each level above the span. */
function TreeGuides() {
  return (
    <span className="absolute inset-y-0 left-[19px] w-[calc((var(--waterfall-level)-1)*14px)] bg-[repeating-linear-gradient(to_right,var(--color-line)_0_1px,transparent_1px_14px)]" />
  );
}

/** Tracks which rows are in view, so a long trace renders only those. */
function useVisibleRows(rowCount: number) {
  const scroller = useRef<HTMLDivElement>(null);
  const [view, setView] = useState({ top: 0, height: 0 });

  useEffect(() => {
    const element = scroller.current;
    if (!element) return;
    const update = () => setView({ top: element.scrollTop, height: element.clientHeight });
    const observer = new ResizeObserver(update);
    observer.observe(element);
    element.addEventListener("scroll", update, { passive: true });
    return () => {
      observer.disconnect();
      element.removeEventListener("scroll", update);
    };
  }, []);

  const [showRow] = useState(() => (index: number) => {
    const element = scroller.current;
    if (!element) return;
    const top = index * ROW_HEIGHT;
    const bottomGap = element.clientHeight - 2 * ROW_HEIGHT;
    if (top < element.scrollTop) {
      element.scrollTop = top;
    } else if (top > element.scrollTop + bottomGap) {
      element.scrollTop = top - bottomGap;
    }
    setView({ top: element.scrollTop, height: element.clientHeight });
  });

  return {
    scroller,
    showRow,
    firstRow: Math.max(0, Math.floor(view.top / ROW_HEIGHT) - OVERSCAN_ROWS),
    lastRow: Math.min(rowCount, Math.ceil((view.top + view.height) / ROW_HEIGHT) + OVERSCAN_ROWS),
  };
}
