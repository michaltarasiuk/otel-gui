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
import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { errorLabel } from "../lib/attributes.ts";
import { subtreeSections } from "../lib/critical-path.ts";
import type { TimeSection } from "../lib/critical-path.ts";
import { formatDuration } from "../lib/format.ts";
import { moveRange, zoomRange } from "../lib/range.ts";
import type { TimeRange } from "../lib/range.ts";
import { ancestorsOf, branchesOf, findRow, isOpen } from "../lib/rows.ts";
import { serviceClass } from "../lib/services.ts";
import { useShortcuts } from "../lib/shortcuts.ts";
import type { SpanNode, SpanTree } from "../lib/span-tree.ts";
import { roundStep, timesIn, timeTicks } from "../lib/ticks.ts";
import { Icon } from "./icon.tsx";
import { ServiceName } from "./service-name.tsx";
import { SteadyText } from "./steady-text.tsx";

interface TraceWaterfallProps {
  tree: SpanTree;
  roots: SpanNode[];
  matches: Set<SpanNode> | null;
  aboveMatches: Set<SpanNode> | null;
  showCritical: boolean;
  full: TimeRange;
  range: TimeRange;
  onRangeChange: (range: TimeRange) => void;
  selected: string | null;
  onSelect: (spanId: string | null) => void;
  toggled: Set<string>;
  onToggledChange: (toggled: Set<string>) => void;
}

const HEADER_HEIGHT = 28;
const ROW_HEIGHT = 27;
const OVERSCAN_ROWS = 8;
const MIN_CRITICAL_SHARE = 0.02;
const MAX_LABEL_STEPS = 5;
const MAX_WHEEL_DELTA = 30;
const WHEEL_DELTA_PER_ZOOM = 100;
const MOVE_KEYS = new Set([
  "ArrowDown",
  "ArrowUp",
  "ArrowLeft",
  "Home",
  "End",
  "PageDown",
  "PageUp",
  "j",
  "k",
]);
const MAX_LABEL_SHARE = 0.94;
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
  roots,
  matches,
  aboveMatches,
  showCritical,
  full,
  range,
  onRangeChange,
  selected,
  onSelect,
  toggled,
  onToggledChange,
}: TraceWaterfallProps) {
  const [hovered, setHovered] = useState<string | null>(null);
  const [focused, setFocused] = useState<string | null>(null);
  const branches = branchesOf(tree);
  const expanded = branches.filter((branch) => isOpen(branch, toggled)).map(({ value }) => value);
  const rows = useMemo(() => visibleWaterfallRows(roots, expanded), [roots, expanded]);
  const { scroller, firstRow, lastRow, showRow } = useVisibleRows(rows.length);

  const lastShown = useRef<string | null>(null);
  const showSelected = useEffectEvent((value: string | null) => {
    if (lastShown.current === value) return;
    lastShown.current = value;
    const row = rows.findIndex(({ item }) => item.value === value);
    if (row === -1) return;
    showRow(row);
    if (hasFocus()) queueMicrotask(() => focusRow(row));
  });
  useEffect(() => showSelected(selected), [selected]);

  function hasFocus() {
    return scroller.current?.contains(document.activeElement) ?? false;
  }

  function select(value: string | null) {
    lastShown.current = value;
    onSelect(value);
  }

  function focusRow(index: number) {
    const row = rows[index];
    if (!row) return;
    flushSync(() => {
      showRow(index);
      setFocused(row.item.value);
    });
    scroller.current
      ?.querySelector<HTMLElement>(`[aria-rowindex="${index + 1}"]`)
      ?.focus({ preventScroll: true });
  }

  function moveFocus(step: 1 | -1) {
    const from = hasFocus() ? focused : (selected ?? focused);
    const current = rows.findIndex(({ item }) => item.value === from);
    if (current === -1) {
      focusRow(Math.ceil((scroller.current?.scrollTop ?? 0) / ROW_HEIGHT));
    } else {
      focusRow(Math.min(Math.max(current + step, 0), rows.length - 1));
    }
  }

  useShortcuts({ j: () => moveFocus(1), k: () => moveFocus(-1) });
  useShortcuts(
    { ArrowDown: () => moveFocus(1), ArrowUp: () => moveFocus(-1) },
    "[role=treegrid], [role=separator], [role=dialog]",
  );

  const timeline = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = scroller.current;
    if (!element) return;
    // React listens passively, which couldn't stop the browser from zooming the page.
    const handleWheel = (event: WheelEvent) => {
      const delta = event.deltaY || event.deltaX;
      const { left = 0, width = 1 } = timeline.current?.getBoundingClientRect() ?? {};
      if (event.ctrlKey || event.metaKey) {
        const anchor = Math.min(Math.max((event.clientX - left) / width, 0), 1);
        const speed = Math.min(Math.max(delta, -MAX_WHEEL_DELTA), MAX_WHEEL_DELTA);
        event.preventDefault();
        onRangeChange(zoomRange(range, Math.exp(speed / WHEEL_DELTA_PER_ZOOM), anchor, full));
      } else if (event.shiftKey) {
        event.preventDefault();
        onRangeChange(moveRange(range, delta / width, full));
      }
    };
    element.addEventListener("wheel", handleWheel, { passive: false });
    return () => element.removeEventListener("wheel", handleWheel);
  }, [scroller, range, full, onRangeChange]);

  const step = roundStep(range, MAX_LABEL_STEPS);
  const ticks = timeTicks(range, step);
  const gridTimes = timesIn(range, step / 2);
  const lastLabelAt = range[0] + (range[1] - range[0]) * MAX_LABEL_SHARE;
  const hoveredParents = ancestorsOf(findRow(tree, hovered));
  // The focused row stays rendered when scrolled away, or the keyboard would lose its place.
  const renderedRows = rows.filter(
    ({ item, index }) => (index >= firstRow && index < lastRow) || item.value === focused,
  );

  return (
    <div
      ref={scroller}
      className="h-full overflow-auto"
      onKeyDownCapture={(event) => {
        const wouldJumpToName = event.key.length === 1 && event.key !== " ";
        if (wouldJumpToName) event.stopPropagation();
      }}
      onKeyUp={({ key }) => {
        if (selected !== null && focused !== selected && MOVE_KEYS.has(key)) select(focused);
      }}
    >
      <Waterfall
        aria-label="Spans"
        aria-rowcount={rows.length}
        items={roots}
        range={range}
        value={selected}
        onValueChange={select}
        expanded={expanded}
        onExpandedChange={(next) => {
          const open = new Set(next);
          const changed = branches.filter((branch) => branch.isGroup === open.has(branch.value));
          onToggledChange(new Set(changed.map(({ value }) => value)));
        }}
        onHighlight={(_value, { index }) => showRow(index)}
        className="relative min-w-195"
        style={{ height: HEADER_HEIGHT + rows.length * ROW_HEIGHT }}
        onMouseLeave={() => setHovered(null)}
      >
        <WaterfallHeaderRow className="sticky top-0 z-10 flex h-7 min-w-195 items-center border-b border-line bg-paper text-small text-muted">
          <WaterfallColumnHeader className="w-75 shrink-0 ps-7.75">Span</WaterfallColumnHeader>
          <WaterfallColumnHeader className="w-24 shrink-0">Service</WaterfallColumnHeader>
          <WaterfallColumnHeader className="w-19 shrink-0 pe-3.5 text-right">
            Duration
          </WaterfallColumnHeader>
          <WaterfallColumnHeader
            ref={timeline}
            aria-label="Timeline"
            className="relative mr-3.5 h-full min-w-0 flex-1 border-l border-line"
          >
            <WaterfallAxis className="relative h-full overflow-hidden tabular-nums">
              {ticks.map(({ time, label }) => (
                <WaterfallTick
                  key={time}
                  time={time}
                  className="absolute inset-s-(--waterfall-tick) ps-1.25 leading-6.5 whitespace-nowrap"
                >
                  {time < lastLabelAt ? label : <span />}
                </WaterfallTick>
              ))}
            </WaterfallAxis>
          </WaterfallColumnHeader>
        </WaterfallHeaderRow>
        <WaterfallAxis className="pointer-events-none absolute top-7 right-3.5 bottom-0 left-118.25">
          {gridTimes.map((time) => (
            <WaterfallTick
              key={time}
              time={time}
              className="absolute inset-y-0 inset-s-(--waterfall-tick) w-px"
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
                isBranch={item.children !== undefined}
                isDimmed={
                  matches !== null &&
                  !matches.has(node) &&
                  (isOpen(node, toggled) || !aboveMatches?.has(node))
                }
                criticalSections={
                  !showCritical
                    ? []
                    : node.isGroup || !isOpen(node, toggled)
                      ? subtreeSections(
                          tree.criticalPath,
                          node,
                          (range[1] - range[0]) * MIN_CRITICAL_SHARE,
                        )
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
  range: TimeRange;
  isBranch: boolean;
  isDimmed: boolean;
  criticalSections: TimeSection[];
  isHoveredParent: boolean;
  onHover: (spanId: string) => void;
  onFocus: (spanId: string) => void;
}

function SpanRow({
  node,
  index,
  range,
  isBranch,
  isDimmed,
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
      className={`absolute inset-x-0 flex min-w-195 h-6.75 cursor-default items-center hover:bg-hover/70 data-selected:bg-selected ${isHoveredParent ? "bg-hover/70" : ""} ${isDimmed ? "opacity-40" : ""}`}
      style={{ top: HEADER_HEIGHT + index * ROW_HEIGHT }}
    >
      <WaterfallRowHeader className="tree-indent relative flex h-full w-75 shrink-0 items-center gap-1 pe-2 data-selected:font-semibold">
        <TreeGuides />
        {isBranch ? (
          <WaterfallIndicator className="group relative flex size-4 shrink-0 cursor-pointer items-center justify-center text-muted hover:text-ink">
            <span className="transition-transform group-data-expanded:rotate-90 motion-reduce:transition-none">
              <Icon name="chevronRight" />
            </span>
          </WaterfallIndicator>
        ) : (
          <span className="w-4 shrink-0" />
        )}
        <SteadyText>{label}</SteadyText>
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
      <WaterfallCell className="w-24 shrink-0 pe-2 text-muted">
        <ServiceName service={span.service} />
      </WaterfallCell>
      <WaterfallCell className="w-19 shrink-0 pe-3.5 text-right tabular-nums">
        {formatDuration(duration)}
      </WaterfallCell>
      <WaterfallBar
        className={`relative mr-3.5 h-full min-w-0 flex-1 border-l border-line overflow-hidden ${error ? "service-error" : serviceClass(span.service)}`}
      >
        {end >= range[0] && start <= range[1] && (
          <div
            className="absolute top-1 flex h-3.75 w-(--waterfall-size) min-w-2 overflow-hidden rounded-sm border border-(--service) bg-(--service-soft)"
            style={{ left: barLeft("var(--waterfall-start)") }}
          >
            {error && (
              <span className="ps-1.25 text-tiny leading-3.25 font-medium whitespace-nowrap text-error-ink">
                {error}
              </span>
            )}
          </div>
        )}
        {events.map(({ name, time }, eventIndex) => (
          <span
            key={eventIndex}
            title={`${name} at ${formatDuration(time)}`}
            data-event={name}
            className="absolute top-2 size-1.75 -translate-x-1/2 rotate-45 border bg-paper border-(--service)"
            style={{ left: `${((time - range[0]) / rangeSize) * 100}%` }}
          />
        ))}
        {criticalSections
          .filter(
            (section) =>
              section.end >= range[0] &&
              section.start <= range[1] &&
              (section.end - section.start >= rangeSize * MIN_CRITICAL_SHARE ||
                (section.start <= start && section.end >= end)),
          )
          .map((section) => (
            <div
              key={section.start}
              data-critical=""
              className="absolute top-5.25 h-0.5 min-w-2 bg-(--service)"
              style={{
                left: barLeft(`${((section.start - range[0]) / rangeSize) * 100}%`),
                width: `${((section.end - section.start) / rangeSize) * 100}%`,
              }}
            />
          ))}
      </WaterfallBar>
    </WaterfallRow>
  );
}

function barLeft(start: string) {
  return `min(${start}, 100% - var(--spacing) * 2)`;
}

export function WaterfallSkeleton() {
  return (
    <div className="appear-late overflow-hidden" aria-hidden="true">
      <div className="sticky top-0 z-10 flex h-7 min-w-195 items-center border-b border-line bg-paper text-small text-muted">
        <div className="w-75 shrink-0 ps-7.75">Span</div>
        <div className="w-24 shrink-0">Service</div>
        <div className="w-19 shrink-0 pe-3.5 text-right">Duration</div>
        <div className="relative mr-3.5 h-full min-w-0 flex-1 border-l border-line" />
      </div>
      {SKELETON_ROWS.map(({ level, name, start, size }) => (
        <div key={name} className="flex h-6.75 min-w-195 items-center">
          <div className="w-75 shrink-0" style={{ paddingLeft: 31 + level * 14 }}>
            <SkeletonBox width={name} height={9} />
          </div>
          <div className="w-24 shrink-0">
            <SkeletonBox width={54} height={9} />
          </div>
          <div className="w-19 shrink-0 pe-3.5">
            <SkeletonBox width={42} height={9} className="ml-auto" />
          </div>
          <div className="relative mr-3.5 h-full min-w-0 flex-1 border-l border-line flex items-center">
            <div style={{ marginLeft: `${start}%`, width: `${size}%` }}>
              <SkeletonBox width="100%" height={13} />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

function TreeGuides() {
  return <span className="tree-guides absolute inset-y-0 left-4.75" />;
}

function useVisibleRows(rowCount: number) {
  const scroller = useRef<HTMLDivElement>(null);
  const [view, setView] = useState({ top: 0, height: 0 });

  useEffect(() => {
    const element = scroller.current;
    if (!element) return;
    const update = () => setView({ top: element.scrollTop, height: element.clientHeight });
    update();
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
    const bottomGap = element.clientHeight - HEADER_HEIGHT - ROW_HEIGHT;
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
