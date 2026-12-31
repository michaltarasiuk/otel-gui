export const TIME_WINDOWS = [
  { name: "5m", label: "5 min", milliseconds: 300_000 },
  { name: "1h", label: "1 h", milliseconds: 3_600_000 },
  { name: "24h", label: "24 h", milliseconds: 86_400_000 },
] as const;

export type WindowName = (typeof TIME_WINDOWS)[number]["name"];

export interface TimeWindow {
  last?: WindowName;
  from?: number;
  to?: number;
}

export function parseTimeWindow({ last, from, to }: Record<string, unknown>): TimeWindow {
  const window = TIME_WINDOWS.find(({ name }) => name === last);
  if (window) {
    return { last: window.name };
  } else if (Number.isSafeInteger(from) && Number.isSafeInteger(to) && Number(from) < Number(to)) {
    return { from: Number(from), to: Number(to) };
  } else {
    return {};
  }
}

export function timeLimits({ last, from, to }: TimeWindow, now = Date.now()) {
  const window = TIME_WINDOWS.find(({ name }) => name === last);
  if (window) {
    return { from: String(now - window.milliseconds), to: String(now) };
  } else {
    return { from: from?.toString(), to: to?.toString() };
  }
}
