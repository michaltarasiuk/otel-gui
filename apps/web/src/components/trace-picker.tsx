import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@ui-sdk/react/popover";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { wordTerm } from "../lib/attributes.ts";
import { formatDuration, formatRecentTime, nanosToMillis } from "../lib/format.ts";
import { tracesQuery } from "../lib/queries.ts";

interface TracePickerProps {
  label: string;
  traceId: string;
  name: string;
}

const MAX_CANDIDATES = 50;

export function TracePicker({ label, traceId, name }: TracePickerProps) {
  return (
    <Popover>
      <PopoverTrigger className="h-6.5 cursor-default rounded-md px-2 whitespace-nowrap hover:bg-hover hover:text-ink aria-expanded:bg-hover">
        {label}
      </PopoverTrigger>
      <PopoverContent
        align="end"
        sideOffset={4}
        className="z-30 w-80 smooth-corners rounded-2xl border border-line bg-paper p-1.5 text-ui text-ink shadow-lg"
      >
        <PopoverTitle className="px-2 pt-1 pb-0.5 font-semibold">Compare with</PopoverTitle>
        <Candidates traceId={traceId} name={name} />
      </PopoverContent>
    </Popover>
  );
}

function Candidates({ traceId, name }: Omit<TracePickerProps, "label">) {
  const { data } = useQuery(tracesQuery({ query: wordTerm(name) ?? undefined }, MAX_CANDIDATES));
  const candidates = data?.traces.filter(
    (trace) => trace.name === name && trace.traceId !== traceId,
  );

  return (
    <ul className="h-60 overflow-auto">
      {candidates?.length === 0 && (
        <li className="px-2 py-1 text-muted">There is no other trace of {name} yet.</li>
      )}
      {candidates?.map((trace) => (
        <li key={trace.traceId}>
          <Link
            to="/compare"
            search={{ first: traceId, second: trace.traceId }}
            className="flex items-center gap-3 rounded-lg px-2 py-1.5 tabular-nums hover:bg-hover"
          >
            <span className="text-muted">{formatRecentTime(trace.startTimeUnixNano)}</span>
            {trace.errorCount > 0 && <span className="text-error-ink">failed</span>}
            <span className="ml-auto font-medium">
              {formatDuration(nanosToMillis(trace.durationNano))}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
