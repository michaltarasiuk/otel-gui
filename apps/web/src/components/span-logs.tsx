import { Link } from "@tanstack/react-router";
import { formatDuration, nanosToMillis } from "../lib/format.ts";
import type { Log, Span } from "../lib/queries.ts";
import { Empty } from "./details.tsx";
import { LogLevel } from "./log-level.tsx";

export function SpanLogs({ logs, span }: { logs: Log[]; span: Span }) {
  return (
    <>
      {logs.length === 0 && <Empty>This span wrote no logs.</Empty>}
      {logs.map((log) => (
        <div key={log.id} className="border-b border-grid px-3.5 py-1.5">
          <div className="flex items-center gap-3 text-muted">
            <LogLevel severity={log.severity} />
            <span className="ms-auto tabular-nums" title="After the start of the span">
              +
              {formatDuration(
                nanosToMillis(BigInt(log.timeUnixNano) - BigInt(span.startTimeUnixNano)),
              )}
            </span>
          </div>
          <p className="font-mono text-small wrap-anywhere whitespace-pre-wrap">
            {log.body || log.eventName}
          </p>
        </div>
      ))}
      <p className="px-3.5 py-2">
        <Link to="/logs" search={{ query: span.traceId }} className="underline">
          Logs of the whole trace
        </Link>
      </p>
    </>
  );
}
