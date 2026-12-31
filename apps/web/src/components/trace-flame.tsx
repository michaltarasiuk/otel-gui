import { useRef } from "react";
import { errorLabel } from "#/lib/attributes.ts";
import { cn } from "#/lib/cn.ts";
import { flameBars } from "#/lib/flame.ts";
import type { FlameBar } from "#/lib/flame.ts";
import { formatDuration } from "#/lib/format.ts";
import type { TimeRange } from "#/lib/range.ts";
import { serviceClass } from "#/lib/services.ts";
import type { SpanNode } from "#/lib/span-tree.ts";
import { roundStep, timeTicks } from "#/lib/ticks.ts";
import { useWheelZoom } from "#/lib/wheel-zoom.ts";

interface TraceFlameProps {
  roots: SpanNode[];
  matches: Set<SpanNode> | null;
  full: TimeRange;
  range: TimeRange;
  onRangeChange: (range: TimeRange) => void;
  selected: string | null;
  onSelect: (spanId: string) => void;
}

const ROW_HEIGHT = 22;
const MAX_LABEL_STEPS = 8;
const MAX_LABEL_SHARE = 0.95;
const SMALLEST_SHARE = 0.0005;

export function TraceFlame(props: TraceFlameProps) {
  const { roots, matches, full, range, onRangeChange, selected, onSelect } = props;
  const scroller = useRef<HTMLDivElement>(null);
  const timeline = useRef<HTMLDivElement>(null);
  const bars = flameBars(roots);
  useWheelZoom({ scroller, timeline, range, full, onRangeChange });

  const matchIds = matches && new Set([...matches].map(({ value }) => value));
  const [start, end] = range;
  const size = end - start;
  const rowCount = bars.reduce((count, { row }) => Math.max(count, row + 1), 0);

  function percent(time: number) {
    return `${((time - start) / size) * 100}%`;
  }

  return (
    <div ref={scroller} className="h-full overflow-auto">
      <div ref={timeline} className="relative mx-3.5 min-h-full overflow-x-clip pt-7">
        {timeTicks(range, roundStep(range, MAX_LABEL_STEPS)).map(({ time, label }) => (
          <div
            key={time}
            className="absolute inset-y-0 border-s border-grid"
            style={{ left: percent(time) }}
          >
            <span className="sticky top-0 ps-1.25 text-small leading-6.5 whitespace-nowrap text-muted tabular-nums">
              {(time - start) / size < MAX_LABEL_SHARE && label}
            </span>
          </div>
        ))}
        <div className="relative" style={{ height: rowCount * ROW_HEIGHT }}>
          {visibleBars(bars, range).map(({ node, row }) => {
            const { value, label, duration, span } = node;
            const isDimmed = matchIds !== null && !matchIds.has(value);
            const left = Math.max(node.start, start);
            return (
              <button
                key={value}
                type="button"
                tabIndex={-1}
                title={`${label}, ${formatDuration(duration)}`}
                onClick={() => onSelect(value)}
                className={cn(
                  "absolute h-5 min-w-0.5 cursor-default truncate rounded-xs border border-(--service) bg-(--service-soft) px-1 text-start text-tiny leading-4 outline-none hover:brightness-95",
                  errorLabel(span) === null ? serviceClass(span.service) : "service-error",
                  value === selected && "inset-ring inset-ring-(--service)",
                  isDimmed && "opacity-40",
                )}
                style={{
                  top: row * ROW_HEIGHT,
                  left: percent(left),
                  width: `${((Math.min(node.end, end) - left) / size) * 100}%`,
                }}
              >
                {label} <span className="opacity-70">{formatDuration(duration)}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function visibleBars(bars: FlameBar[], [start, end]: TimeRange) {
  const smallest = (end - start) * SMALLEST_SHARE;
  const drawnUntil: number[] = [];
  return bars.filter(({ node, row }) => {
    if (node.end < start || node.start > end) return false;
    const isHidden = node.end - node.start < smallest && node.start < (drawnUntil[row] ?? -1);
    if (!isHidden) drawnUntil[row] = Math.max(node.end, node.start + smallest);
    return !isHidden;
  });
}
