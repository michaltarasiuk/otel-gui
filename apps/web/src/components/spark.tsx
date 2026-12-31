import type { ReactNode } from "react";
import { cn } from "#/lib/cn.ts";
import { serviceClass } from "#/lib/services.ts";

const HEIGHT = 20;

interface SparkAreaProps {
  label: string;
  counts: number[];
  failedCounts?: number[];
}

export function SparkArea({ label, counts, failedCounts = [] }: SparkAreaProps) {
  const highest = Math.max(1, ...counts);
  const isAllFailed = counts.every((count, i) => count === failedCounts[i]);
  return (
    <Spark label={label} width={counts.length - 1}>
      {!isAllFailed && (
        <Area counts={counts} highest={highest} className="fill-grid stroke-field" />
      )}
      <Area
        counts={failedCounts}
        highest={highest}
        hidesZeros={!isAllFailed}
        className="fill-error-fill stroke-error-mid"
      />
    </Spark>
  );
}

interface AreaProps {
  counts: number[];
  highest: number;
  hidesZeros?: boolean;
  className: string;
}

function Area({ counts, highest, hidesZeros = false, className }: AreaProps) {
  if (counts.length === 0) return null;
  const points = counts.map((count, i) => `${i} ${HEIGHT - 1 - (count / highest) * (HEIGHT - 3)}`);
  const bottom = hidesZeros ? HEIGHT - 1 : HEIGHT;
  const line = points.map((point, i) => {
    const isHidden = hidesZeros && counts[i] === 0 && counts[i - 1] === 0;
    return `${i === 0 || isHidden ? "M" : "L"}${point}`;
  });
  return (
    <g className={className}>
      <path d={`M0 ${bottom}L${points.join("L")}V${bottom}z`} className="stroke-none" />
      <path
        d={line.join("")}
        className="fill-none"
        strokeWidth={1.5}
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
    </g>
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
