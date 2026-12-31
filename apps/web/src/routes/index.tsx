import { LOOPBACK_HOST, OTLP_HTTP_DEFAULT_PORT } from "@otel-gui/api/constants";
import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { SkeletonBox } from "skullet/react";
import { Icon } from "../components/icon.tsx";
import { Message, Page } from "../components/page.tsx";
import { ServiceName } from "../components/service-name.tsx";
import { formatDuration, formatRecentTime, nanosToMillis } from "../lib/format.ts";
import { tracesQuery } from "../lib/queries.ts";
import type { TraceSummary } from "../lib/queries.ts";
import { useShortcuts } from "../lib/shortcuts.ts";

export const Route = createFileRoute("/")({ component: TracesPage });

const OTLP_ADDRESS = `${LOOPBACK_HOST}:${OTLP_HTTP_DEFAULT_PORT}`;
const EXAMPLE_COMMAND = `telemetrygen traces --otlp-http --otlp-insecure --otlp-endpoint ${OTLP_ADDRESS} --traces 3 --child-spans 4`;
const SKELETON_NAME_WIDTHS = [90, 60, 75, 105, 85, 115, 95, 80, 110, 70, 88, 64, 100, 78];

function TracesPage() {
  const { data: traces, isError } = useQuery(tracesQuery);

  return (
    <Page
      path={<h1 className="font-semibold">Traces</h1>}
      aside={
        <span>
          Receiving on <span className="font-mono text-small">{OTLP_ADDRESS}</span>
        </span>
      }
      status={<Status traces={traces} isError={isError} />}
    >
      <main className="min-h-0 flex-1 scroll-pt-7.25 overflow-auto">
        {isError && !traces ? (
          <Message title="Can't reach the API">
            Start it with <code className="font-mono">pnpm dev</code>. This page keeps trying.
          </Message>
        ) : traces?.length === 0 ? (
          <Message title="No traces yet">
            Send traces to <code className="font-mono">http://{OTLP_ADDRESS}/v1/traces</code>, or
            create a few examples with telemetrygen:
            <code className="mt-3 block overflow-x-auto rounded-sm border border-line bg-chrome px-3 py-2 font-mono text-small text-ink">
              {EXAMPLE_COMMAND}
            </code>
          </Message>
        ) : (
          <TraceTable traces={traces} />
        )}
      </main>
    </Page>
  );
}

function Status({ traces, isError }: { traces?: TraceSummary[]; isError: boolean }) {
  const failed = traces?.filter(({ errorCount }) => errorCount > 0).length ?? 0;
  return (
    <>
      {traces ? (
        <span>
          <span className="text-ink">{traces.length}</span> traces
        </span>
      ) : (
        !isError && <span>Loading traces</span>
      )}
      {failed > 0 && <span className="text-error-ink">{failed} with errors</span>}
      {isError && <span className="text-error-ink">Can't reach the API, retrying</span>}
      <span className="ml-auto">Shows the newest 100 traces</span>
    </>
  );
}

function TraceTable({ traces }: { traces?: TraceSummary[] }) {
  return (
    <table className="w-full min-w-190 table-fixed [&_tr>:first-child]:ps-3.5 border-separate border-spacing-0 text-left tabular-nums [&_td]:h-7.75 [&_td]:border-b [&_td]:border-grid [&_td]:px-3">
      <thead className="text-small text-muted [&_th]:sticky [&_th]:top-0 [&_th]:z-10 [&_th]:h-7.25 [&_th]:border-b [&_th]:border-line [&_th]:bg-paper [&_th]:px-3 [&_th]:font-normal">
        <tr>
          <th className="w-39.5" aria-sort="descending">
            Started ↓
          </th>
          <th className="w-36">Service</th>
          <th>Trace</th>
          <th className="w-43 text-right">Duration</th>
          <th className="w-36 text-right">Spans</th>
          <th className="w-43">
            <span className="ps-5">Errors</span>
          </th>
        </tr>
      </thead>
      {traces ? (
        <TraceRows traces={traces} />
      ) : (
        <tbody aria-hidden="true" className="appear-late">
          {SKELETON_NAME_WIDTHS.map((width) => (
            <SkeletonRow key={width} nameWidth={width} />
          ))}
        </tbody>
      )}
    </table>
  );
}

function TraceRows({ traces }: { traces: TraceSummary[] }) {
  const [listedAtFirst] = useState(() => new Set(traces.map(({ traceId }) => traceId)));
  const body = useRef<HTMLTableSectionElement>(null);

  function moveFocus(step: 1 | -1) {
    const links = [...(body.current?.querySelectorAll("a") ?? [])];
    const current = links.findIndex((link) => link === document.activeElement);
    const next = links[Math.min(Math.max(current + step, 0), links.length - 1)];
    next?.focus({ preventScroll: true });
    next?.closest("tr")?.scrollIntoView({ block: "nearest" });
  }

  useShortcuts({
    ArrowDown: () => moveFocus(1),
    ArrowUp: () => moveFocus(-1),
    j: () => moveFocus(1),
    k: () => moveFocus(-1),
  });

  return (
    <tbody ref={body}>
      {traces.map((trace) => (
        <TraceRow
          key={trace.traceId}
          trace={trace}
          hasJustArrived={!listedAtFirst.has(trace.traceId)}
        />
      ))}
    </tbody>
  );
}

function TraceRow({ trace, hasJustArrived }: { trace: TraceSummary; hasJustArrived: boolean }) {
  return (
    <tr className={`relative hover:bg-hover ${hasJustArrived ? "just-arrived" : ""}`}>
      <td className="text-muted">{formatRecentTime(trace.startTimeUnixNano)}</td>
      <td>
        <ServiceName service={trace.service} />
      </td>
      <td className="truncate font-medium">
        <Link
          to="/traces/$traceId"
          params={{ traceId: trace.traceId }}
          className="outline-none after:absolute after:inset-0 focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-focus"
        >
          {trace.name}
        </Link>
      </td>
      <td className="text-right">{formatDuration(nanosToMillis(trace.durationNano))}</td>
      <td className="text-right">{trace.spanCount}</td>
      <td>
        {trace.errorCount > 0 && (
          <span className="flex items-center gap-1 ps-5 text-error-ink">
            <Icon name="error" size={14} />
            {trace.errorCount} {trace.errorCount === 1 ? "error" : "errors"}
          </span>
        )}
      </td>
    </tr>
  );
}

function SkeletonRow({ nameWidth }: { nameWidth: number }) {
  return (
    <tr>
      <td>
        <SkeletonBox width={78} height={9} />
      </td>
      <td>
        <SkeletonBox width={54} height={9} />
      </td>
      <td>
        <SkeletonBox width={nameWidth} height={9} />
      </td>
      <td>
        <SkeletonBox width={42} height={9} className="ml-auto" />
      </td>
      <td>
        <SkeletonBox width={14} height={9} className="ml-auto" />
      </td>
      <td />
    </tr>
  );
}
