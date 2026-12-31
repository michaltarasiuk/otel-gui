import type { ReactNode } from "react";
import { cn } from "../lib/cn.ts";
import { serviceClass } from "../lib/services.ts";

const HEIGHT = 20;
const BAR_WIDTH = 0.8;

interface SparkBarsProps {
  label: string;
  counts: number[];
  failedCounts?: number[];
}

export function SparkBars({ label, counts, failedCounts = [] }: SparkBarsProps) {
  const highest = Math.max(1, ...counts);
  return (
    <Spark label={label} width={counts.length}>
      <path d={barsPath(counts, highest)} className="fill-field" />
      <path d={barsPath(failedCounts, highest)} className="fill-error" />
    </Spark>
  );
}

interface SparkLineProps {
  label: string;
  service: string;
  values: (number | null)[];
}

export function SparkLine({ label, service, values }: SparkLineProps) {
  const highest = Math.max(...values.map((value) => value ?? 0)) || 1;
  const points = values.flatMap((value, i) =>
    value === null ? [] : [`${i + 0.5} ${(1 - value / highest) * (HEIGHT - 2) + 1}`],
  );
  return (
    <Spark label={label} width={values.length}>
      <path
        d={`M${points.join("L")}${points.length === 1 ? "h0" : ""}`}
        className={cn("fill-none stroke-(--service)", serviceClass(service))}
        strokeWidth={1.5}
        strokeLinecap="round"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
    </Spark>
  );
}

interface SparkProps {
  label: string;
  width: number;
  children: ReactNode;
}

function Spark({ label, width, children }: SparkProps) {
  return (
    <svg
      role="img"
      aria-label={label}
      viewBox={`0 0 ${width} ${HEIGHT}`}
      preserveAspectRatio="none"
      className="block h-5 w-full"
    >
      {children}
    </svg>
  );
}

function barsPath(counts: number[], highest: number) {
  return counts
    .map((count, i) => {
      if (count === 0) return "";
      const height = Math.max((count / highest) * HEIGHT, 1.5);
      return `M${i} ${HEIGHT}v${-height}h${BAR_WIDTH}v${height}z`;
    })
    .join("");
}
