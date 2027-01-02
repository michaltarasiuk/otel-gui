import { Link } from "@tanstack/react-router";
import { SkeletonBox } from "skullet/react";
import { formatDuration, nanosToMillis } from "#/lib/format.ts";
import type { Log, Span } from "#/lib/queries.ts";
import { Empty } from "./details.tsx";
import { LogLevel } from "./log-level.tsx";

interface SpanLogsProps {
  logs?: Log[];
  isError: boolean;
  span: Span;
}

export function SpanLogs({ logs, isError, span }: SpanLogsProps) {
  return (
    <>
      {logs?.length === 0 && <Empty>This span wrote no logs.</Empty>}
      {!logs && isError && <Empty>Couldn't load the logs, retrying.</Empty>}
      {!logs && !isError && (
        <div
          aria-hidden="true"
          className="appear-late flex flex-col gap-3 border-b border-grid px-3.5 py-2.5"
        >
          <SkeletonBox width={50} height={9} />
          <SkeletonBox width={240} height={9} className="max-w-full" />
        </div>
      )}
      {logs?.map((log) => (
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
