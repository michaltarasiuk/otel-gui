import { useMemo, useRef, useState } from "react";
import type { KeyboardEvent, PointerEvent } from "react";
import { errorLabel } from "../lib/attributes.ts";
import { moveRange, zoomRange } from "../lib/range.ts";
import type { TimeRange } from "../lib/range.ts";
import { rowsInOrder } from "../lib/search.ts";
import { serviceClass } from "../lib/services.ts";
import type { SpanNode, SpanTree } from "../lib/span-tree.ts";
import { roundStep, timeTicks } from "../lib/ticks.ts";

interface TraceOverviewProps {
  tree: SpanTree;
  full: TimeRange;
  range: TimeRange;
  onRangeChange: (range: TimeRange) => void;
}

const MAX_STEPS = 10;
const CHART_WIDTH = 1000;
const CHART_HEIGHT = 50;
const MAX_LINE_GAP = 2;
const MIN_LINE_WIDTH = 1.5;
// A shorter drag is a click that slipped.
const MIN_DRAG_SHARE = 0.005;
const LAST_LABEL_AT = 0.95;
const KEY_ZOOM = 0.8;
const KEY_MOVE = 0.1;

export function TraceOverview({ tree, full, range, onRangeChange }: TraceOverviewProps) {
  const chart = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<TimeRange | null>(null);
  const ticks = timeTicks(full, roundStep(full, MAX_STEPS));
  const lines = useMemo(() => spanLines(tree, full), [tree, full]);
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
      "+": () => zoomRange(range, KEY_ZOOM, 0.5, full),
      "=": () => zoomRange(range, KEY_ZOOM, 0.5, full),
      "-": () => zoomRange(range, 1 / KEY_ZOOM, 0.5, full),
      ArrowLeft: () => moveRange(range, -KEY_MOVE, full),
      ArrowRight: () => moveRange(range, KEY_MOVE, full),
      Escape: () => full,
    }[event.key];
    if (!next || event.metaKey || event.ctrlKey) return;
    event.preventDefault();
    onRangeChange(next());
  }

  return (
    <div
      role="group"
      tabIndex={0}
      aria-label="Whole trace. Press plus or minus to zoom, arrows to move, Escape to reset."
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
            className="absolute inset-y-0 border-l border-grid ps-1 text-[11px] leading-[18px] whitespace-nowrap text-muted tabular-nums"
            style={{ left: `${shareOf(time) * 100}%` }}
          >
            {shareOf(time) < LAST_LABEL_AT && label}
          </div>
        ))}
        <svg
          viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}
          preserveAspectRatio="none"
          shapeRendering="crispEdges"
          aria-hidden="true"
          className="absolute inset-x-0 top-[18px] h-[50px] w-full"
        >
          {lines.map(([className, path]) => (
            <path
              key={className}
              d={path}
              className={`${className} stroke-(--service)`}
              strokeWidth="1.5"
              vectorEffect="non-scaling-stroke"
            />
          ))}
        </svg>
        {!isWhole && (
          <>
            <div
              className="absolute inset-y-0 left-0 border-r border-focus bg-chrome/75"
              style={{ width: `${shareOf(start) * 100}%` }}
            />
            <div
              className="absolute inset-y-0 right-0 border-l border-focus bg-chrome/75"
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

/** One SVG path per colour, so even a trace of thousands of spans is only a few elements. */
function spanLines({ roots }: SpanTree, [fullStart, fullEnd]: TimeRange) {
  // A group stands for its calls, as in the closed row of the waterfall.
  const rows = rowsInOrder(roots).filter(({ parent }) => !parent?.isGroup);
  const gap = Math.min(MAX_LINE_GAP, CHART_HEIGHT / rows.length);
  const scale = CHART_WIDTH / (fullEnd - fullStart);
  const paths = new Map<string, string>();

  for (const [index, node] of rows.entries()) {
    const className = colourOf(node);
    const x = (node.start - fullStart) * scale;
    const width = Math.max(node.duration * scale, MIN_LINE_WIDTH);
    const line = `M${x.toFixed(2)} ${((index + 0.5) * gap).toFixed(2)}h${width.toFixed(2)}`;
    paths.set(className, (paths.get(className) ?? "") + line);
  }
  return [...paths];
}

function colourOf({ span }: SpanNode) {
  return (errorLabel(span) === null && serviceClass(span.service)) || "service-error";
}
