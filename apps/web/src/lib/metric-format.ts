import { formatDuration } from "./format.ts";

const MILLISECONDS: Record<string, number> = {
  s: 1000,
  ms: 1,
  us: 0.001,
  ns: 0.000001,
  min: 60_000,
  h: 3_600_000,
};
const BYTE_UNITS = ["B", "KB", "MB", "GB", "TB"];
const NUMBER_FORMAT = new Intl.NumberFormat("en", {
  notation: "compact",
  maximumSignificantDigits: 3,
});

export function formatMetric(value: number, unit: string, isRate = false) {
  const milliseconds = MILLISECONDS[unit];
  if (isRate) {
    return `${formatAmount(value, unit)}/s`;
  } else if (milliseconds !== undefined && value >= 0) {
    return formatDuration(value * milliseconds);
  } else {
    return formatAmount(value, unit);
  }
}

function formatAmount(value: number, unit: string) {
  if (unit === "By") return formatBytes(value);
  if (unit === "%") return `${NUMBER_FORMAT.format(value)}%`;
  return `${NUMBER_FORMAT.format(value)} ${unitName(unit, value)}`.trim();
}

function unitName(unit: string, value: number) {
  const counted = /^\{(.*)\}$/.exec(unit)?.[1];
  if (counted === undefined) {
    return unit === "1" ? "" : unit;
  } else if (value === 1 || counted.endsWith("s")) {
    return counted;
  } else {
    return `${counted}s`.replace(/([^aeiou])ys$/, "$1ies");
  }
}

function formatBytes(value: number) {
  const power = Math.min(
    Math.max(Math.floor(Math.log2(Math.abs(value) || 1) / 10), 0),
    BYTE_UNITS.length - 1,
  );
  return `${Number((value / 1024 ** power).toPrecision(3))} ${BYTE_UNITS[power]}`;
}
