import { Link } from "@tanstack/react-router";
import { useRef } from "react";
import { cn } from "#/lib/cn.ts";
import { formatCount, formatDateTime, formatRecentTime } from "#/lib/format.ts";
import { levelOf } from "#/lib/log-filters.ts";
import type { LogPattern } from "#/lib/queries.ts";
import { useRowKeys } from "#/lib/row-keys.ts";
import { DataTable, SkeletonCell, SkeletonRows } from "./data-table.tsx";
import { DetailsHeader, Facts } from "./details.tsx";
import { LogLevel } from "./log-level.tsx";
import { ServiceName } from "./service-name.tsx";
import { SparkArea } from "./spark.tsx";

const ERROR = 17;
const SKELETON_WIDTHS = [340, 260, 400, 310, 280, 360, 220, 380, 300, 250, 330, 290, 370, 240];

interface LogPatternTableProps {
  patterns?: LogPattern[];
  selectedId?: string;
  onSelect: (id: string) => void;
}

export function LogPatternTable({ patterns, selectedId, onSelect }: LogPatternTableProps) {
  const body = useRef<HTMLTableSectionElement>(null);
  useRowKeys(body);

  return (
    <DataTable className="min-w-160">
      <thead>
        <tr>
          <th className="w-39.5">Last time</th>
          <th className="w-26">Level</th>
          <th className="w-32">Service</th>
          <th>Message</th>
          <th className="hidden w-40 @5xl:table-cell">Over time</th>
          <th className="w-20 text-end" aria-sort="descending">
            Times
          </th>
        </tr>
      </thead>
      {patterns ? (
        <tbody ref={body}>
          {patterns
            .toSorted((a, b) => b.count - a.count)
            .map(({ id, pattern, severity, service, counts, count, lastSeen }) => (
              <tr
                key={id}
                className={cn("relative hover:bg-hover", id === selectedId && "bg-selected")}
              >
                <td className="text-muted">{formatRecentTime(lastSeen)}</td>
                <td>
                  <LogLevel severity={severity} />
                </td>
                <td>
                  <ServiceName service={service} />
                </td>
                <td className="truncate font-mono text-small">
                  <button
                    type="button"
                    data-row
                    onClick={() => onSelect(id)}
                    className="block w-full cursor-default truncate text-start outline-none after:absolute after:inset-0 focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-focus"
                  >
                    {pattern}
                  </button>
                </td>
                <td className="hidden @5xl:table-cell">
                  <SparkArea
                    label="Logs over time"
                    counts={counts}
                    failedCounts={severity >= ERROR ? counts : undefined}
                  />
                </td>
                <td className="text-end font-medium">{formatCount(count)}</td>
              </tr>
            ))}
        </tbody>
      ) : (
        <SkeletonRows widths={SKELETON_WIDTHS}>
          {(width) => (
            <>
              <SkeletonCell width={78} />
              <SkeletonCell width={50} />
              <SkeletonCell width={54} />
              <SkeletonCell width={width} />
              <SkeletonCell width={136} className="hidden @5xl:table-cell" />
              <SkeletonCell width={20} isNumeric />
            </>
          )}
        </SkeletonRows>
      )}
    </DataTable>
  );
}

interface LogPatternDetailsProps {
  pattern: LogPattern;
  onClose: () => void;
}

export function LogPatternDetails({ pattern, onClose }: LogPatternDetailsProps) {
  const { severity, service, count, firstSeen, lastSeen, newest } = pattern;

  return (
    <section aria-label="Similar logs" className="h-full overflow-auto">
      <DetailsHeader
        title={`${levelOf(severity).name === "unknown" ? "" : levelOf(severity).label} logs`.trim()}
        service={service}
        onClose={onClose}
      />
      <Facts
        facts={[
          ["Times", formatCount(count)],
          ["First seen", formatDateTime(firstSeen)],
          ["Last seen", formatDateTime(lastSeen)],
        ]}
      />
      <p className="border-y border-line bg-chrome px-3.5 py-2 font-mono text-small leading-4.75 wrap-anywhere whitespace-pre-wrap">
        {pattern.pattern}
      </p>
      <h3 className="border-b border-line px-3.5 pt-3 pb-1.5 text-small text-muted">
        {newest.length < count ? `Newest ${newest.length} of ${formatCount(count)}` : "All of them"}
      </h3>
      <ul>
        {newest.map(({ id, message, traceId, spanId, timeUnixNano }) => (
          <li
            key={id}
            className="flex min-h-7.75 items-center gap-3 border-b border-grid px-3.5 py-1"
          >
            <span className="shrink-0 text-muted tabular-nums">
              {formatRecentTime(timeUnixNano)}
            </span>
            {traceId === null ? (
              <span className="min-w-0 truncate font-mono text-small" title={message}>
                {message}
              </span>
            ) : (
              <Link
                to="/traces/$traceId"
                params={{ traceId }}
                search={{ span: spanId ?? undefined }}
                title={message}
                className="min-w-0 truncate font-mono text-small underline"
              >
                {message}
              </Link>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
