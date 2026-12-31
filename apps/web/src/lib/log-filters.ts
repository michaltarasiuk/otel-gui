import { parseTimeWindow } from "./time-window.ts";
import type { TimeWindow } from "./time-window.ts";

const LEVELS = [
  { name: "error", label: "Error", minSeverity: 17, className: "bg-error" },
  { name: "warning", label: "Warning", minSeverity: 13, className: "bg-yellow" },
  { name: "info", label: "Info", minSeverity: 9, className: "bg-blue" },
  { name: "debug", label: "Debug", minSeverity: 1, className: "bg-field" },
] as const;
const UNKNOWN_LEVEL = { name: "unknown", label: "–", className: "bg-field" } as const;

export type LogLevel = (typeof LEVELS)[number]["name"];

export interface LogFilters extends TimeWindow {
  query?: string;
  level?: LogLevel;
  service?: string;
  similar?: boolean;
}

export const NO_LOG_FILTERS: LogFilters = {
  query: undefined,
  level: undefined,
  service: undefined,
  similar: undefined,
  last: undefined,
  from: undefined,
  to: undefined,
};

export function parseLogFilters(search: Record<string, unknown>): LogFilters {
  const { query, level, service, similar } = search;
  return {
    ...parseTimeWindow(search),
    query: query === undefined ? undefined : String(query),
    level: LEVELS.find(({ name }) => name === level)?.name,
    service: service === undefined ? undefined : String(service),
    similar: similar === true || undefined,
  };
}

export function levelOf(severity: number) {
  return LEVELS.find(({ minSeverity: least }) => severity >= least) ?? UNKNOWN_LEVEL;
}

export function minSeverity(level: LogLevel | undefined) {
  return LEVELS.find(({ name }) => name === level)?.minSeverity ?? 0;
}
