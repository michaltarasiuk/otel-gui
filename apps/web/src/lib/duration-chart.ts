import { nanosToMillis } from "./format.ts";
import type { TraceSummary } from "./queries.ts";
import type { TimeRange } from "./range.ts";

export interface DurationPoint {
  trace: TraceSummary;
  start: number;
  duration: number;
  x: number;
  y: number;
}

export interface DurationSelection {
  from: number;
  to: number;
  shortest: number;
  longest: number;
}

export interface Box {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

const SHORTEST_MS = 0.001;

export function durationScale(traces: TraceSummary[]): TimeRange {
  const powers = traces.map(({ durationNano }) => Math.log10(shown(nanosToMillis(durationNano))));
  if (powers.length === 0) return [0, 3];
  const lowest = powers.reduce((a, b) => Math.min(a, b));
  const highest = powers.reduce((a, b) => Math.max(a, b));
  return [Math.floor(lowest), Math.max(Math.ceil(highest), Math.floor(lowest) + 1)];
}

export function placePoints(traces: TraceSummary[], [from, to]: TimeRange, scale: TimeRange) {
  return traces.map((trace): DurationPoint => {
    const start = nanosToMillis(trace.startTimeUnixNano);
    const duration = nanosToMillis(trace.durationNano);
    const power = Math.log10(shown(duration));
    return {
      trace,
      start,
      duration,
      x: (start - from) / (to - from),
      y: 1 - (power - scale[0]) / (scale[1] - scale[0]),
    };
  });
}

export function selectionOf(box: Box, [from, to]: TimeRange, scale: TimeRange): DurationSelection {
  const durationAt = (y: number) => 10 ** (scale[0] + (1 - y) * (scale[1] - scale[0]));
  const shortest = durationAt(box.bottom);
  return {
    from: Math.floor(from + box.left * (to - from)),
    to: Math.ceil(from + box.right * (to - from)),
    shortest: shortest <= SHORTEST_MS ? 0 : shortest,
    longest: durationAt(box.top),
  };
}

function shown(duration: number) {
  return Math.max(duration, SHORTEST_MS);
}
