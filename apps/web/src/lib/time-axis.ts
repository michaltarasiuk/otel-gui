import { TIME_STEPS } from "@otel-gui/api/constants";
import type { TimeRange } from "./range.ts";

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const DAY = 24 * 60 * MINUTE;

export function clockTicks([start, end]: TimeRange, maxTicks: number) {
  const longest = TIME_STEPS.at(-1)!;
  const step =
    TIME_STEPS.find((candidate) => (end - start) / candidate <= maxTicks) ??
    Math.ceil((end - start) / longest / maxTicks) * longest;
  const offset = new Date(start).getTimezoneOffset() * MINUTE;
  const first = Math.ceil((start - offset) / step) * step + offset;
  const count = Math.max(0, Math.floor((end - first) / step) + 1);
  return Array.from({ length: count }, (_, index) => {
    const time = first + index * step;
    return { time, label: formatClock(time, step) };
  });
}

export function formatClock(time: number, step: number) {
  if (step >= DAY) {
    return new Intl.DateTimeFormat("en", { month: "short", day: "numeric" }).format(time);
  }
  return new Intl.DateTimeFormat("en", {
    hour: "2-digit",
    minute: "2-digit",
    second: step < MINUTE ? "2-digit" : undefined,
    fractionalSecondDigits: step < SECOND ? 3 : undefined,
    hourCycle: "h23",
  }).format(time);
}
