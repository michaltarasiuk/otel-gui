const NANOS_PER_MILLI = 1_000_000;
export const DURATION_UNITS = [
  { name: "s", milliseconds: 1000 },
  { name: "ms", milliseconds: 1 },
  { name: "µs", milliseconds: 0.001 },
];
const TIME: Intl.DateTimeFormatOptions = {
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  fractionalSecondDigits: 3,
  hourCycle: "h23",
};
const timeFormat = new Intl.DateTimeFormat("en", TIME);
const countFormat = new Intl.NumberFormat("en");
const costFormat = new Intl.NumberFormat("en", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 4,
  maximumFractionDigits: 4,
});
const dateTimeFormat = new Intl.DateTimeFormat("en", { month: "short", day: "numeric", ...TIME });

export function nanosToMillis(nanos: string | bigint) {
  return Number(nanos) / NANOS_PER_MILLI;
}

export function formatDuration(milliseconds: number) {
  const totalSeconds = Math.round(milliseconds / 1000);
  if (totalSeconds >= 60) return `${Math.floor(totalSeconds / 60)} min ${totalSeconds % 60} s`;

  const rounded = Number(milliseconds.toPrecision(3));
  if (rounded === 0) return "0 ms";

  const unit = DURATION_UNITS.find((candidate) => rounded >= candidate.milliseconds);
  if (unit) {
    return `${(rounded / unit.milliseconds).toPrecision(3)} ${unit.name}`;
  } else {
    return `${Math.round(milliseconds * NANOS_PER_MILLI)} ns`;
  }
}

export function formatName(name: string) {
  return name || "(no name)";
}

export function formatDateTime(unixNano: string) {
  return dateTimeFormat.format(nanosToMillis(unixNano));
}

export function formatRecentTime(unixNano: string, now = new Date()) {
  const date = new Date(nanosToMillis(unixNano));
  const isToday = date.toDateString() === now.toDateString();
  return (isToday ? timeFormat : dateTimeFormat).format(date);
}

export function formatCount(count: number) {
  return countFormat.format(count);
}

export function formatCost(dollars: number) {
  return dollars > 0 && dollars < 0.0001 ? "< $0.0001" : costFormat.format(dollars);
}

export function formatShare(share: number) {
  const percent = share * 100;
  return percent > 0 && percent < 1 ? "< 1%" : `${Math.round(percent)}%`;
}
