import { useRef, useState } from "react";
import type { PointerEvent } from "react";
import type { TimeRange } from "../lib/range.ts";
import { clockTicks, formatClock } from "../lib/time-axis.ts";

export interface HistogramSeries {
  name: string;
  className: string;
}

export interface HistogramBucket {
  start: number;
  counts: number[];
}

interface TimeHistogramProps {
  label: string;
  range: TimeRange;
  step: number;
  series: HistogramSeries[];
  buckets: HistogramBucket[];
  onSelect: (range: TimeRange) => void;
}

const MAX_TICKS = 10;
const MAX_LABEL_SHARE = 0.95;
const TOOLTIP_FLIP_SHARE = 0.6;

export function TimeHistogram(props: TimeHistogramProps) {
  const { label, range, step, series, buckets, onSelect } = props;
  const [start, end] = range;
  const chart = useRef<HTMLDivElement>(null);
  const [hovered, setHovered] = useState<number | null>(null);
  const [dragStart, setDragStart] = useState<number | null>(null);

  const highest = Math.max(1, ...buckets.map(({ counts }) => total(counts)));
  const marked: TimeRange | null =
    hovered === null
      ? null
      : [Math.min(hovered, dragStart ?? hovered), Math.max(hovered, dragStart ?? hovered) + step];
  const markedCounts = series.map((_, index) =>
    total(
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
        {clockTicks(range, MAX_TICKS).map(({ time, label: tick }) => (
          <div
            key={time}
            className="absolute inset-y-0 border-l border-grid ps-1 text-tiny leading-4.5 whitespace-nowrap text-muted tabular-nums"
            style={{ left: percent(time) }}
          >
            {(time - start) / (end - start) < MAX_LABEL_SHARE && tick}
          </div>
        ))}
        {marked && (
          <div
            className="absolute inset-y-0 bg-selected"
            style={{ left: percent(marked[0]), right: `calc(100% - ${percent(marked[1])})` }}
          />
        )}
        <div className="absolute inset-x-0 top-5 bottom-0">
          {buckets.map(({ start: time, counts }) => (
            <div
              key={time}
              className="absolute inset-y-0 flex flex-col-reverse pe-px"
              style={{ left: percent(time), width: percent(start + step) }}
            >
              {series.map(
                ({ name, className }, index) =>
                  (counts[index] ?? 0) > 0 && (
                    <div
                      key={name}
                      className={`min-h-0.5 transition-all first:rounded-none last:rounded-t-xs ${className}`}
                      style={{ height: `${((counts[index] ?? 0) / highest) * 100}%` }}
                    />
                  ),
              )}
            </div>
          ))}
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
                <span className={`size-2 rounded-xs ${className}`} />
                {markedCounts[index]} {name}
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function total(counts: number[]) {
  return counts.reduce((sum, count) => sum + count, 0);
}
