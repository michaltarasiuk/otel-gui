import { useRef, useState } from "react";
import type { KeyboardEvent, PointerEvent } from "react";
import { errorLabel } from "#/lib/attributes.ts";
import { cn } from "#/lib/cn.ts";
import { flameBars } from "#/lib/flame.ts";
import { moveRange } from "#/lib/range.ts";
import type { TimeRange } from "#/lib/range.ts";
import { serviceClass } from "#/lib/services.ts";
import type { SpanNode, SpanTree } from "#/lib/span-tree.ts";
import { roundStep, timeTicks } from "#/lib/ticks.ts";

interface TraceOverviewProps {
  tree: SpanTree;
  full: TimeRange;
  range: TimeRange;
  onRangeChange: (range: TimeRange) => void;
}

const MAX_STEPS = 10;
const CHART_WIDTH = 1000;
const CHART_HEIGHT = 50;
const MAX_ROW_HEIGHT = 6;
const BAR_SHARE = 0.5;
const MIN_BAR_SIZE = 1.5;
const MIN_DRAG_SHARE = 0.005;
const MAX_LABEL_SHARE = 0.95;
const KEY_MOVE = 0.1;

export function TraceOverview({ tree, full, range, onRangeChange }: TraceOverviewProps) {
  const chart = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<TimeRange | null>(null);
  const ticks = timeTicks(full, roundStep(full, MAX_STEPS));
  const { barHeight, paths } = spanBars(tree, full);
  const [start, end] = drag ? sorted(drag) : range;
  const isWhole = start <= full[0] && end >= full[1];

  function shareOf(time: number) {
    return (time - full[0]) / (full[1] - full[0]);
  }

  function timeAt({ clientX }: PointerEvent) {
    const { left = 0, width = 1 } = chart.current?.getBoundingClientRect() ?? {};
    const share = Math.min(Math.max((clientX - left) / width, 0), 1);
    return full[0] + share * (full[1] - full[0]);
  }

  function finishDrag() {
    if (drag && Math.abs(shareOf(drag[1]) - shareOf(drag[0])) >= MIN_DRAG_SHARE) {
      onRangeChange(sorted(drag));
    }
    setDrag(null);
  }

  function handleKey(event: KeyboardEvent) {
    const next = {
      ArrowLeft: () => moveRange(range, -KEY_MOVE, full),
      ArrowRight: () => moveRange(range, KEY_MOVE, full),
    }[event.key];
    if (!next || event.metaKey || event.ctrlKey) return;
    event.preventDefault();
    onRangeChange(next());
  }

  return (
    <div
      role="group"
      tabIndex={0}
      aria-label="Whole trace. Press plus or minus to zoom, arrows to move, 0 to reset."
      title="Drag to zoom in"
      className="h-18 shrink-0 cursor-crosshair touch-none border-b border-line px-3.5 select-none"
      onKeyDown={handleKey}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        const time = timeAt(event);
        setDrag([time, time]);
      }}
      onPointerMove={(event) => {
        if (drag) setDrag([drag[0], timeAt(event)]);
      }}
      onPointerUp={finishDrag}
      onPointerCancel={() => setDrag(null)}
    >
      <div ref={chart} className="relative h-full">
        {ticks.map(({ time, label }) => (
          <div
            key={time}
            className="absolute inset-y-0 border-s border-grid ps-1 text-tiny leading-4.5 whitespace-nowrap text-muted tabular-nums"
            style={{ left: `${shareOf(time) * 100}%` }}
          >
            {shareOf(time) < MAX_LABEL_SHARE && label}
          </div>
        ))}
        <svg
          viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}
          preserveAspectRatio="none"
          shapeRendering="crispEdges"
          aria-hidden="true"
          className="absolute inset-x-0 top-4.5 h-12.5 w-full"
        >
          {paths.map(([className, path]) => (
            <path
              key={className}
              d={path}
              className={cn(className, "stroke-(--service)")}
              strokeWidth={barHeight}
              vectorEffect="non-scaling-stroke"
            />
          ))}
        </svg>
        {!isWhole && (
          <>
            <div
              className="absolute inset-y-0 inset-s-0 border-e border-focus bg-chrome/75"
              style={{ width: `${shareOf(start) * 100}%` }}
            />
            <div
              className="absolute inset-y-0 inset-e-0 border-s border-focus bg-chrome/75"
              style={{ width: `${(1 - shareOf(end)) * 100}%` }}
            />
          </>
        )}
      </div>
    </div>
  );
}

function sorted([from, to]: TimeRange): TimeRange {
  return from <= to ? [from, to] : [to, from];
}

function spanBars({ roots }: SpanTree, [fullStart, fullEnd]: TimeRange) {
  const bars = flameBars(roots);
  const rowCount = bars.reduce((count, { row }) => Math.max(count, row + 1), 1);
  const rowHeight = Math.min(MAX_ROW_HEIGHT, CHART_HEIGHT / rowCount);
  const scale = CHART_WIDTH / (fullEnd - fullStart);
  const paths = new Map<string, string>();

  for (const { node, row } of bars) {
    const className = colourOf(node);
    const x = (node.start - fullStart) * scale;
    const width = Math.max(node.duration * scale, MIN_BAR_SIZE);
    const bar = `M${x.toFixed(2)} ${((row + 0.5) * rowHeight).toFixed(2)}h${width.toFixed(2)}`;
    paths.set(className, (paths.get(className) ?? "") + bar);
  }
  return { barHeight: Math.max(rowHeight * BAR_SHARE, MIN_BAR_SIZE), paths: [...paths] };
}

function colourOf({ span }: SpanNode) {
  return errorLabel(span) === null ? serviceClass(span.service) : "service-error";
}
