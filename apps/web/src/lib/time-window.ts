export const TIME_WINDOWS = [
  { name: "5m", label: "5 min", milliseconds: 300_000 },
  { name: "1h", label: "1 h", milliseconds: 3_600_000 },
  { name: "24h", label: "24 h", milliseconds: 86_400_000 },
] as const;

const MAX_TIME = Date.UTC(9999, 0);

export type WindowName = (typeof TIME_WINDOWS)[number]["name"];

export interface TimeWindow {
  last?: WindowName;
  from?: number;
  to?: number;
}

export function parseTimeWindow({ last, from, to }: Record<string, unknown>): TimeWindow {
  const window = TIME_WINDOWS.find(({ name }) => name === last);
  const isRange = !window && isTime(from) && isTime(to) && from < to;
  return {
    last: window?.name,
    from: isRange ? from : undefined,
    to: isRange ? to : undefined,
  };
}

function isTime(value: unknown): value is number {
  return Number.isSafeInteger(value) && Number(value) >= 0 && Number(value) <= MAX_TIME;
}

export function timeLimits({ last, from, to }: TimeWindow, now = Date.now()) {
  const window = TIME_WINDOWS.find(({ name }) => name === last);
  if (window) {
    return { from: String(now - window.milliseconds), to: String(now) };
  } else {
    return { from: from?.toString(), to: to?.toString() };
  }
}
