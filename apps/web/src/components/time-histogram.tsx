import { useRef, useState } from "react";
import type { PointerEvent } from "react";
import { SkeletonBox } from "skullet/react";
import { cn } from "#/lib/cn.ts";
import type { TimeRange } from "#/lib/range.ts";
import { clockTicks, formatClock } from "#/lib/time-axis.ts";
import { sum } from "#/lib/timeline.ts";
import type { TimelineBucket } from "#/lib/timeline.ts";

interface HistogramSeries {
  name: string;
  className: string;
}

interface TimeHistogramProps {
  label: string;
  range: TimeRange;
  step: number;
  series: HistogramSeries[];
  buckets: TimelineBucket[];
  onSelect: (range: TimeRange) => void;
}

const MAX_TICKS = 10;
const MAX_LABEL_SHARE = 0.95;
const TOOLTIP_FLIP_SHARE = 0.6;
const MIN_SEGMENT_PX = 2;

export function TimeHistogram(props: TimeHistogramProps) {
  const { label, range, step, series, buckets, onSelect } = props;
  const [start, end] = range;
  const chart = useRef<HTMLDivElement>(null);
  const [hovered, setHovered] = useState<number | null>(null);
  const [dragStart, setDragStart] = useState<number | null>(null);

  const highest = Math.max(1, ...buckets.map(({ counts }) => sum(counts)));
  const steps = Array.from(
    { length: Math.round((end - start) / step) },
    (_, index) => start + index * step,
  );
  const countsByStart = new Map(buckets.map((bucket) => [bucket.start, bucket.counts]));
  const marked: TimeRange | null =
    hovered === null
      ? null
      : [Math.min(hovered, dragStart ?? hovered), Math.max(hovered, dragStart ?? hovered) + step];
  const markedCounts = series.map((_, index) =>
    sum(
      buckets
        .filter((bucket) => marked && bucket.start >= marked[0] && bucket.start < marked[1])
        .map(({ counts }) => counts[index] ?? 0),
    ),
  );

  function percent(time: number) {
    return `${((time - start) / (end - start)) * 100}%`;
  }

  function bucketAt({ clientX }: PointerEvent) {
    const { left = 0, width = 1 } = chart.current?.getBoundingClientRect() ?? {};
    const index = Math.floor((((clientX - left) / width) * (end - start)) / step);
    const last = Math.round((end - start) / step) - 1;
    return start + Math.min(Math.max(index, 0), last) * step;
  }

  return (
    <div
      role="img"
      aria-label={label}
      className="relative h-18 shrink-0 cursor-crosshair touch-none border-b border-line px-3.5 select-none"
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        setDragStart(bucketAt(event));
      }}
      onPointerMove={(event) => setHovered(bucketAt(event))}
      onPointerUp={() => {
        if (marked && dragStart !== null) onSelect(marked);
        setDragStart(null);
      }}
      onPointerCancel={() => setDragStart(null)}
      onPointerLeave={() => setHovered(null)}
    >
      <div ref={chart} className="relative h-full">
        {marked && (
          <div
            className="absolute inset-y-0 bg-selected"
            style={{ left: percent(marked[0]), right: `calc(100% - ${percent(marked[1])})` }}
          />
        )}
        {clockTicks(range, MAX_TICKS).map(({ time, label: tick }) => (
          <div
            key={time}
            className="absolute inset-y-0 border-s border-grid ps-1 text-tiny leading-4.5 whitespace-nowrap text-muted tabular-nums"
            style={{ left: percent(time) }}
          >
            {(time - start) / (end - start) < MAX_LABEL_SHARE && tick}
          </div>
        ))}
        <div key={step} className="absolute inset-x-0 top-5 bottom-0">
          {steps.map((time) => {
            const counts = countsByStart.get(time) ?? [];
            return (
              <div
                key={time}
                className="absolute inset-y-0 isolate overflow-hidden"
                style={{ left: percent(time), width: percent(start + step) }}
              >
                {series.map(({ name, className }, index) => {
                  const stacked = counts.slice(0, index + 1);
                  const share = sum(stacked) / highest;
                  const shown = stacked.filter((count) => count > 0).length;
                  const raised = (shown - share * series.length) * MIN_SEGMENT_PX;
                  return (
                    <div
                      key={name}
                      className={cn(
                        "absolute inset-y-0 inset-e-px inset-s-0 transition-transform duration-200 ease-out motion-reduce:transition-none",
                        sum(stacked) === sum(counts) && "rounded-t-xs",
                        className,
                      )}
                      style={{
                        zIndex: -index,
                        transform: `translateY(calc(${(1 - share) * 100}% - ${raised}px))`,
                      }}
                    />
                  );
                })}
              </div>
            );
          })}
        </div>
        {marked && (
          <div
            className="pointer-events-none absolute top-full z-20 mt-1 flex items-center gap-3 rounded-md border border-line bg-paper px-2 py-1 text-small whitespace-nowrap tabular-nums shadow-md"
            style={
              (marked[0] - start) / (end - start) < TOOLTIP_FLIP_SHARE
                ? { left: percent(marked[0]) }
                : { right: `calc(100% - ${percent(marked[1])})` }
            }
          >
            <span className="text-muted">
              {formatClock(marked[0], step)} – {formatClock(marked[1], step)}
            </span>
            {series.map(({ name, className }, index) => (
              <span key={name} className="flex items-center gap-1.5">
                <span className={cn("size-2 rounded-xs", className)} />
                {markedCounts[index]} {name}
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export function HistogramSkeleton({ barCount }: { barCount: number }) {
  const heights = Array.from(
    { length: barCount },
    (_, bar) => 55 + 25 * Math.sin(bar / 4) + 15 * Math.sin(bar * 1.9),
  );

  return (
    <div className="h-18 shrink-0 border-b border-line px-3.5 pt-5">
      <div aria-hidden="true" className="appear-late flex h-full items-end gap-px">
        {heights.map((height, bar) => (
          <span key={bar} className="flex-1" style={{ height: `${height}%` }}>
            <SkeletonBox width="100%" height="100%" />
          </span>
        ))}
      </div>
    </div>
  );
}
