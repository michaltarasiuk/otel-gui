import { Link } from "@tanstack/react-router";
import { formatDateTime, formatRecentTime } from "../lib/format.ts";
import type { ErrorGroup } from "../lib/queries.ts";
import { DetailsHeader, Facts } from "./details.tsx";
import { ErrorBox } from "./error-box.tsx";

interface ErrorDetailsProps {
  error: ErrorGroup;
  onClose: () => void;
}

export function ErrorDetails({ error, onClose }: ErrorDetailsProps) {
  const { type, message, stack, service, operation, count, traceCount } = error;
  const { firstSeen, lastSeen, occurrences } = error;

  return (
    <section aria-label="Error details" className="h-full overflow-auto">
      <DetailsHeader title={operation} service={service} onClose={onClose} />
      <Facts
        facts={[
          ["Times", String(count)],
          ["Traces", String(traceCount)],
          ["First seen", formatDateTime(firstSeen)],
          ["Last seen", formatDateTime(lastSeen)],
        ]}
      />
      <ErrorBox title={type} message={message} stack={stack} />
      <h3 className="border-b border-line px-3.5 pt-3 pb-1.5 text-small text-muted">
        {occurrences.length < count
          ? `Newest ${occurrences.length} of ${count}`
          : "Where it happened"}
      </h3>
      <ul>
        {occurrences.map(({ traceId, spanId, name, message: ownMessage, timeUnixNano }) => (
          <li key={`${traceId}${spanId}`}>
            <Link
              to="/traces/$traceId"
              params={{ traceId }}
              search={{ span: spanId }}
              className="flex min-h-7.75 items-center gap-3 border-b border-grid px-3.5 py-1 hover:bg-hover"
            >
              <span className="shrink-0 text-muted tabular-nums">
                {formatRecentTime(timeUnixNano)}
              </span>
              <span className="min-w-0 truncate underline" title={ownMessage}>
                {ownMessage === message ? name : ownMessage}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
