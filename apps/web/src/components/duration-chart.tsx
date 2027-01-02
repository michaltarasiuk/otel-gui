import { useRef, useState } from "react";
import type { PointerEvent } from "react";
import { SkeletonBox } from "skullet/react";
import { cn } from "#/lib/cn.ts";
import { durationScale, placePoints, selectionOf } from "#/lib/duration-chart.ts";
import type { Box, DurationPoint, DurationSelection } from "#/lib/duration-chart.ts";
import { formatDuration, formatRecentTime } from "#/lib/format.ts";
import type { TraceSummary } from "#/lib/queries.ts";
import type { TimeRange } from "#/lib/range.ts";
import { clockTicks } from "#/lib/time-axis.ts";

interface DurationChartProps {
  traces: TraceSummary[];
  range: TimeRange;
  selection: DurationSelection | null;
  onSelect: (selection: DurationSelection | null) => void;
  onOpen: (trace: TraceSummary) => void;
}

interface Point {
  x: number;
  y: number;
}

const SKELETON_LINES = [0, 1, 2, 3];
const SKELETON_DOTS = [
  { x: 4, y: 62 },
  { x: 11, y: 38 },
  { x: 17, y: 71 },
  { x: 24, y: 55 },
  { x: 31, y: 20 },
  { x: 38, y: 66 },
  { x: 44, y: 47 },
  { x: 52, y: 74 },
  { x: 59, y: 33 },
  { x: 66, y: 58 },
  { x: 73, y: 69 },
  { x: 81, y: 42 },
  { x: 88, y: 64 },
  { x: 95, y: 28 },
];
const VIEW_WIDTH = 1000;
const VIEW_HEIGHT = 100;
const MAX_TICKS = 10;
const MAX_LABEL_SHARE = 0.95;
const REACH_PX = 12;
const MIN_DRAG_PX = 5;
const TOOLTIP_FLIP_SHARE = 0.6;

export function DurationChart(props: DurationChartProps) {
  const { traces, range, selection, onSelect, onOpen } = props;
  const chart = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<{ from: Point; to: Point } | null>(null);
  const [hovered, setHovered] = useState<DurationPoint | null>(null);
  const [from, to] = range;
  const [lowest, highest] = durationScale(traces);

  const points = placePoints(traces, range, [lowest, highest]);
  const failed = points.filter(({ trace }) => trace.errorCount > 0);
  const passed = points.filter(({ trace }) => trace.errorCount === 0);
  const powers = Array.from({ length: highest - lowest }, (_, index) => lowest + index);
  const selected = drag ? boxOf(drag.from, drag.to) : selection && boxFor(selection);

  function boxFor(chosen: DurationSelection): Box {
    return {
      left: clampShare((chosen.from - from) / (to - from)),
      right: clampShare((chosen.to - from) / (to - from)),
      top: clampShare(1 - (Math.log10(chosen.longest) - lowest) / (highest - lowest)),
      bottom: clampShare(1 - (Math.log10(chosen.shortest) - lowest) / (highest - lowest)),
    };
  }

  function pointAt({ clientX, clientY }: PointerEvent): Point {
    const { left, top, width, height } = chart.current!.getBoundingClientRect();
    return {
      x: clampShare((clientX - left) / width),
      y: clampShare((clientY - top) / height),
    };
  }

  function distance(a: Point, b: Point) {
    const { width, height } = chart.current!.getBoundingClientRect();
    return Math.hypot((a.x - b.x) * width, (a.y - b.y) * height);
  }

  function nearest(point: Point) {
    let best: DurationPoint | null = null;
    let reach = REACH_PX;
    for (const candidate of points) {
      const length = distance(point, candidate);
      if (length > reach) continue;
      best = candidate;
      reach = length;
    }
    return best;
  }

  function finishDrag() {
    if (!drag) return;
    setDrag(null);
    if (distance(drag.from, drag.to) >= MIN_DRAG_PX) {
      onSelect(selectionOf(boxOf(drag.from, drag.to), range, [lowest, highest]));
    } else {
      const point = nearest(drag.from);
      if (point) onOpen(point.trace);
      else onSelect(null);
    }
  }

  return (
    <div
      role="img"
      aria-label="How long each trace took, over time"
      className={cn(
        "relative h-40 shrink-0 touch-none border-b border-line px-3.5 select-none",
        hovered ? "cursor-pointer" : "cursor-crosshair",
      )}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        setDrag({ from: pointAt(event), to: pointAt(event) });
      }}
      onPointerMove={(event) => {
        const point = pointAt(event);
        if (drag) setDrag({ from: drag.from, to: point });
        setHovered(drag ? null : nearest(point));
      }}
      onPointerUp={finishDrag}
      onPointerCancel={() => setDrag(null)}
      onPointerLeave={() => setHovered(null)}
    >
      {clockTicks(range, MAX_TICKS).map(({ time, label }) => {
        const share = (time - from) / (to - from);
        return (
          <div key={time} className="pointer-events-none absolute inset-y-0 inset-e-20 inset-s-3.5">
            <div
              className="absolute inset-y-0 border-s border-grid ps-1 text-tiny leading-4.5 whitespace-nowrap text-muted tabular-nums"
              style={{ left: `${share * 100}%` }}
            >
              {share < MAX_LABEL_SHARE && label}
            </div>
          </div>
        );
      })}
      <div ref={chart} className="absolute top-6 inset-e-20 bottom-2 inset-s-3.5">
        {powers.map((power) => (
          <div
            key={power}
            className="absolute -inset-e-16.5 inset-s-0 border-b border-grid text-end text-tiny text-muted"
            style={{ bottom: `${((power - lowest) / (highest - lowest)) * 100}%` }}
          >
            {formatDuration(10 ** power)}
          </div>
        ))}
        <svg
          viewBox={`0 0 ${VIEW_WIDTH} ${VIEW_HEIGHT}`}
          preserveAspectRatio="none"
          aria-hidden="true"
          className="absolute inset-0 size-full overflow-visible"
        >
          <Dots points={passed} className="stroke-muted/50" />
          <Dots points={failed} className="stroke-error" />
          {hovered && <Dots points={[hovered]} className="stroke-ink" />}
        </svg>
        {selected && (
          <div
            className="pointer-events-none absolute rounded-xs border border-focus bg-focus/10"
            style={{
              left: `${selected.left * 100}%`,
              right: `${(1 - selected.right) * 100}%`,
              top: `${selected.top * 100}%`,
              bottom: `${(1 - selected.bottom) * 100}%`,
            }}
          />
        )}
        {hovered && (
          <div
            className="pointer-events-none absolute z-20 m-2.5 flex items-center gap-3 rounded-md border border-line bg-paper px-2 py-1 text-small whitespace-nowrap tabular-nums shadow-md"
            style={{
              top: `${hovered.y * 100}%`,
              ...(hovered.x < TOOLTIP_FLIP_SHARE
                ? { left: `${hovered.x * 100}%` }
                : { right: `${(1 - hovered.x) * 100}%` }),
            }}
          >
            <span className="font-medium">{hovered.trace.name}</span>
            <span>{formatDuration(hovered.duration)}</span>
            <span className="text-muted">{formatRecentTime(hovered.trace.startTimeUnixNano)}</span>
          </div>
        )}
      </div>
    </div>
  );
}

export function DurationSkeleton() {
  return (
    <div className="relative h-40 shrink-0 border-b border-line">
      <div
        aria-hidden="true"
        className="appear-late absolute top-6 inset-e-20 bottom-2 inset-s-3.5"
      >
        <div className="absolute inset-y-0 -inset-e-16.5 inset-s-0 flex flex-col justify-between">
          {SKELETON_LINES.map((line) => (
            <div key={line} className="relative border-b border-grid">
              <span className="absolute inset-e-0 bottom-1">
                <SkeletonBox width={36} height={8} />
              </span>
            </div>
          ))}
        </div>
        {SKELETON_DOTS.map(({ x, y }) => (
          <span key={x} className="absolute" style={{ left: `${x}%`, top: `${y}%` }}>
            <SkeletonBox width={7} height={7} radius="50%" />
          </span>
        ))}
      </div>
    </div>
  );
}

function Dots({ points, className }: { points: DurationPoint[]; className: string }) {
  return (
    <path
      d={points
        .map(({ x, y }) => `M${(x * VIEW_WIDTH).toFixed(2)} ${(y * VIEW_HEIGHT).toFixed(2)}h0`)
        .join("")}
      className={className}
      strokeWidth="7"
      strokeLinecap="round"
      vectorEffect="non-scaling-stroke"
    />
  );
}

function clampShare(share: number) {
  return Math.min(Math.max(share, 0), 1);
}

function boxOf(a: Point, b: Point): Box {
  return {
    left: Math.min(a.x, b.x),
    right: Math.max(a.x, b.x),
    top: Math.min(a.y, b.y),
    bottom: Math.max(a.y, b.y),
  };
}
