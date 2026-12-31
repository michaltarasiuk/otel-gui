import { Link } from "@tanstack/react-router";
import { formatCount, formatDuration, formatRecentTime } from "../lib/format.ts";
import type { DatabaseQuery } from "../lib/queries.ts";
import { DetailsHeader, Facts } from "./details.tsx";
import { CopyButton } from "./icon-button.tsx";

const MIN_REPEATS = 3;

interface QueryDetailsProps {
  query: DatabaseQuery;
  onClose: () => void;
}

export function QueryDetails({ query, onClose }: QueryDetailsProps) {
  const { text, system, service, count, failed, traceCount, total, median, p95 } = query;
  const { mostRepeated, slowest } = query;

  return (
    <section aria-label="Query details" className="h-full overflow-auto">
      <DetailsHeader
        title={system || "Database"}
        service={service}
        actions={<CopyButton text={text} label="Copy query" />}
        onClose={onClose}
      />
      <Facts
        facts={[
          ["Times", formatCount(count)],
          ["Failed", formatCount(failed)],
          ["Traces", formatCount(traceCount)],
          ["Total", formatDuration(total)],
          ["Median", formatDuration(median)],
          ["p95", formatDuration(p95)],
        ]}
      />
      <p className="border-y border-line bg-chrome px-3.5 py-2 font-mono text-small leading-4.75 wrap-anywhere">
        {text}
      </p>
      {mostRepeated.count >= MIN_REPEATS && (
        <p className="px-3.5 pt-2.5">
          <Link
            to="/traces/$traceId"
            params={{ traceId: mostRepeated.traceId }}
            className="underline"
          >
            One trace
          </Link>{" "}
          ran it {mostRepeated.count} times. One query for everything may be faster.
        </p>
      )}
      <h3 className="border-b border-line px-3.5 pt-3 pb-1.5 text-small text-muted">
        {slowest.length < count ? `Slowest ${slowest.length} of ${formatCount(count)}` : "Slowest"}
      </h3>
      <ul>
        {slowest.map(({ traceId, spanId, duration, timeUnixNano }) => (
          <li key={`${traceId}${spanId}`}>
            <Link
              to="/traces/$traceId"
              params={{ traceId }}
              search={{ span: spanId }}
              className="flex h-7.75 items-center gap-3 border-b border-grid px-3.5 tabular-nums hover:bg-hover"
            >
              <span className="w-20 underline">{formatDuration(duration)}</span>
              <span className="text-muted">{formatRecentTime(timeUnixNano)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
