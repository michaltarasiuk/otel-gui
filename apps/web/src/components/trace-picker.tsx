import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@ui-sdk/react/popover";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { wordTerm } from "../lib/attributes.ts";
import { formatDuration, formatName, formatRecentTime, nanosToMillis } from "../lib/format.ts";
import { tracesQuery } from "../lib/queries.ts";

interface TracePickerProps {
  label: string;
  traceId: string;
  name: string;
}

const MAX_CANDIDATES = 50;

export function TracePicker({ label, traceId, name }: TracePickerProps) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger className="h-6.5 cursor-default rounded-md px-2 whitespace-nowrap hover:bg-hover hover:text-ink aria-expanded:bg-hover">
        {label}
      </PopoverTrigger>
      <PopoverContent
        align="end"
        sideOffset={4}
        className="popup z-30 w-80 smooth-corners rounded-2xl border border-line bg-paper p-1.5 text-ui text-ink shadow-lg"
      >
        <PopoverTitle className="px-2 pt-1 pb-0.5 font-semibold">Compare with</PopoverTitle>
        <Candidates traceId={traceId} name={formatName(name)} onChosen={() => setOpen(false)} />
      </PopoverContent>
    </Popover>
  );
}

interface CandidatesProps extends Omit<TracePickerProps, "label"> {
  onChosen: () => void;
}

function Candidates({ traceId, name, onChosen }: CandidatesProps) {
  const query = name === formatName("") ? undefined : (wordTerm(name) ?? undefined);
  const { data } = useQuery(tracesQuery({ query }, MAX_CANDIDATES));
  const candidates = data?.traces.filter(
    (trace) => formatName(trace.name) === name && trace.traceId !== traceId,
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
            onClick={onChosen}
            className="flex items-center gap-3 rounded-lg px-2 py-1.5 tabular-nums hover:bg-hover"
          >
            <span className="text-muted">{formatRecentTime(trace.startTimeUnixNano)}</span>
            {trace.errorCount > 0 && <span className="text-error-ink">failed</span>}
            <span className="ms-auto font-medium">
              {formatDuration(nanosToMillis(trace.durationNano))}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
