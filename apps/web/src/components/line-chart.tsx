import { useRef, useState } from "react";
import type { PointerEvent } from "react";
import { cn } from "../lib/cn.ts";
import type { Line, LinePoint } from "../lib/metric-lines.ts";
import type { TimeRange } from "../lib/range.ts";
import { roundStep, timesIn } from "../lib/ticks.ts";
import { clockTicks, formatClock } from "../lib/time-axis.ts";

interface Exemplar extends LinePoint {
  traceId: string;
  spanId: string;
}

interface LineChartProps {
  label: string;
  range: TimeRange;
  step: number;
  lines: Line[];
  exemplars: Exemplar[];
  format: (value: number) => string;
  onSelect: (range: TimeRange) => void;
  onOpen: (exemplar: Exemplar) => void;
}

interface Pointer {
  x: number;
  y: number;
}

const VIEW_WIDTH = 1000;
const VIEW_HEIGHT = 100;
const MAX_TICKS = 10;
const MAX_VALUE_STEPS = 4;
const MAX_LABEL_SHARE = 0.95;
const MAX_GAP_STEPS = 3;
const MIN_DRAG_SHARE = 0.01;
const REACH_PX = 10;
const TOOLTIP_FLIP_SHARE = 0.6;

export function LineChart(props: LineChartProps) {
  const { label, range, step, lines, exemplars, format, onSelect, onOpen } = props;
  const [from, to] = range;
  const chart = useRef<HTMLDivElement>(null);
  const [pointer, setPointer] = useState<Pointer | null>(null);
  const [dragStart, setDragStart] = useState<number | null>(null);
  const [hoveredExemplar, setHoveredExemplar] = useState<Exemplar | null>(null);

  const values = [...lines.flatMap(({ points }) => points), ...exemplars].map(({ value }) => value);
  const lowest = values.reduce((a, b) => Math.min(a, b), 0);
  const highest = values.reduce((a, b) => Math.max(a, b), lowest);
  const valueStep = roundStep([lowest, highest === lowest ? lowest + 1 : highest], MAX_VALUE_STEPS);
  const bottom = Math.floor(lowest / valueStep) * valueStep;
  const top = Math.max(Math.ceil(highest / valueStep), 1) * valueStep;

  const hoveredTime = pointer && Math.floor(timeAt(pointer.x) / step) * step;
  const marked = pointer && dragStart !== null && [dragStart, pointer.x].sort((a, b) => a - b);

  function xOf(time: number) {
    return (time - from) / (to - from);
  }

  function yOf(value: number) {
    return 1 - (value - bottom) / (top - bottom);
  }

  function timeAt(x: number) {
    return from + x * (to - from);
  }

  function pointerAt({ clientX, clientY }: PointerEvent): Pointer {
    const { left, top: above, width, height } = chart.current!.getBoundingClientRect();
    return {
      x: Math.min(Math.max((clientX - left) / width, 0), 1),
      y: (clientY - above) / height,
    };
  }

  function nearestExemplar({ x, y }: Pointer) {
    const { width, height } = chart.current!.getBoundingClientRect();
    let best: Exemplar | null = null;
    let reach = REACH_PX;
    for (const exemplar of exemplars) {
      const distance = Math.hypot(
        (xOf(exemplar.time) - x) * width,
        (yOf(exemplar.value) - y) * height,
      );
      if (distance > reach) continue;
      best = exemplar;
      reach = distance;
    }
    return best;
  }

  function finishDrag(event: PointerEvent) {
    if (dragStart === null) return;
    setDragStart(null);
    const end = pointerAt(event);
    if (Math.abs(end.x - dragStart) >= MIN_DRAG_SHARE) {
      const [first = 0, last = 0] = [dragStart, end.x].sort((a, b) => a - b);
      onSelect([Math.floor(timeAt(first)), Math.ceil(timeAt(last))]);
    } else {
      const exemplar = nearestExemplar(end);
      if (exemplar) onOpen(exemplar);
    }
  }

  function pathOf(points: LinePoint[]) {
    return points
      .map(({ time, value }, i) => {
        const previous = points[i - 1];
        const next = points[i + 1];
        const position = `${(xOf(time) * VIEW_WIDTH).toFixed(2)} ${(yOf(value) * VIEW_HEIGHT).toFixed(2)}`;
        const isConnected = previous && time - previous.time <= MAX_GAP_STEPS * step;
        const isAlone = !isConnected && !(next && next.time - time <= MAX_GAP_STEPS * step);
        return `${isConnected ? "L" : "M"}${position}${isAlone ? "h0" : ""}`;
      })
      .join("");
  }

  return (
    <div
      role="img"
      aria-label={label}
      className={cn(
        "relative h-72 shrink-0 touch-none px-3.5 select-none",
        hoveredExemplar ? "cursor-pointer" : "cursor-crosshair",
      )}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        setDragStart(pointerAt(event).x);
      }}
      onPointerMove={(event) => {
        const next = pointerAt(event);
        setPointer(next);
        setHoveredExemplar(dragStart === null ? nearestExemplar(next) : null);
      }}
      onPointerUp={finishDrag}
      onPointerCancel={() => setDragStart(null)}
      onPointerLeave={() => {
        setPointer(null);
        setHoveredExemplar(null);
      }}
    >
      <div className="absolute inset-y-0 inset-e-3.5 inset-s-28">
        {clockTicks(range, MAX_TICKS).map(({ time, label: tick }) => (
          <div
            key={time}
            className="absolute inset-y-0 border-s border-grid ps-1 text-tiny leading-4.5 whitespace-nowrap text-muted tabular-nums"
            style={{ left: `${xOf(time) * 100}%` }}
          >
            {xOf(time) < MAX_LABEL_SHARE && tick}
          </div>
        ))}
      </div>
      <div ref={chart} className="absolute top-7 inset-e-3.5 bottom-4 inset-s-28">
        {timesIn([bottom, top], valueStep).map((value) => (
          <div
            key={value}
            className="absolute inset-x-0 border-t border-grid"
            style={{ top: `${yOf(value) * 100}%` }}
          >
            <span className="absolute -top-2 inset-e-full me-2 max-w-24 truncate text-tiny leading-4 whitespace-nowrap text-muted tabular-nums">
              {format(value)}
            </span>
          </div>
        ))}
        {marked && (
          <div
            className="absolute inset-y-0 bg-selected"
            style={{ left: `${marked[0]! * 100}%`, right: `${(1 - marked[1]!) * 100}%` }}
          />
        )}
        {hoveredTime !== null && !marked && (
          <div
            className="absolute inset-y-0 border-s border-muted"
            style={{ left: `${Math.max(xOf(hoveredTime), 0) * 100}%` }}
          />
        )}
        <svg
          viewBox={`0 0 ${VIEW_WIDTH} ${VIEW_HEIGHT}`}
          preserveAspectRatio="none"
          aria-hidden="true"
          className="absolute inset-0 size-full overflow-visible"
        >
          {lines.map(({ name, className, points }) => (
            <path
              key={name}
              d={pathOf(points)}
              className={cn("fill-none stroke-(--service)", className)}
              strokeWidth={2}
              strokeLinecap="round"
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
            />
          ))}
        </svg>
        {exemplars.map((exemplar) => (
          <span
            key={`${exemplar.traceId}${exemplar.time}`}
            className={cn(
              "absolute size-1.75 -translate-1/2 rotate-45 border border-ink",
              exemplar === hoveredExemplar ? "bg-ink" : "bg-paper",
            )}
            style={{ left: `${xOf(exemplar.time) * 100}%`, top: `${yOf(exemplar.value) * 100}%` }}
          />
        ))}
        {pointer && hoveredTime !== null && !marked && (
          <div
            className="pointer-events-none absolute top-1 z-20 mx-2.5 rounded-md border border-line bg-paper px-2 py-1 text-small whitespace-nowrap tabular-nums shadow-md"
            style={
              pointer.x < TOOLTIP_FLIP_SHARE
                ? { left: `${pointer.x * 100}%` }
                : { right: `${(1 - pointer.x) * 100}%` }
            }
          >
            {hoveredExemplar ? (
              <>
                <div className="font-medium">{format(hoveredExemplar.value)}</div>
                <div className="text-muted">Click to open the trace</div>
              </>
            ) : (
              <>
                <div className="text-muted">{formatClock(hoveredTime, step)}</div>
                {lines.map(({ name, className, points }) => {
                  const point = points.find(({ time }) => time === hoveredTime);
                  return (
                    <div key={name} className={cn("flex items-center gap-1.5", className)}>
                      <span className="size-2 rounded-xs bg-(--service)" />
                      <span className="max-w-60 truncate">{name}</span>
                      <span className="ms-auto ps-3 font-medium">
                        {point ? format(point.value) : "–"}
                      </span>
                    </div>
                  );
                })}
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
