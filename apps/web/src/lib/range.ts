export type TimeRange = [number, number];

export const MIN_RANGE_MS = 0.001;

export function zoomRange(range: TimeRange, factor: number, anchor: number, full: TimeRange) {
  const size = range[1] - range[0];
  const fullSize = full[1] - full[0];
  const newSize = Math.min(Math.max(size * factor, Math.min(MIN_RANGE_MS, fullSize)), fullSize);
  return fitRange(range[0] + (size - newSize) * anchor, newSize, full);
}

export function moveRange([start, end]: TimeRange, by: number, full: TimeRange) {
  const size = end - start;
  return fitRange(start + size * by, size, full);
}

function fitRange(start: number, size: number, full: TimeRange): TimeRange {
  const fitted = Math.min(Math.max(start, full[0]), full[1] - size);
  return [fitted, fitted + size];
}
