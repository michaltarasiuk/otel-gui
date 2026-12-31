import { LOOPBACK_HOST, OTLP_HTTP_DEFAULT_PORT } from "@otel-gui/api/constants";
import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useRef, useState } from "react";
import type { ReactNode } from "react";
import { SkeletonBox } from "skullet/react";
import { CommonAttributes } from "../components/common-attributes.tsx";
import { DurationChart } from "../components/duration-chart.tsx";
import { Icon } from "../components/icon.tsx";
import { Message, Page } from "../components/page.tsx";
import { ServiceName } from "../components/service-name.tsx";
import { TimeHistogram } from "../components/time-histogram.tsx";
import { TraceListToolbar } from "../components/trace-list-toolbar.tsx";
import type { DurationSelection } from "../lib/duration-chart.ts";
import { formatDuration, formatRecentTime, nanosToMillis } from "../lib/format.ts";
import { traceHistogramQuery, tracesQuery } from "../lib/queries.ts";
import type { TraceHistogram, TraceList, TraceSummary } from "../lib/queries.ts";
import { useShortcuts } from "../lib/shortcuts.ts";
import { isFiltering, NO_FILTERS } from "../lib/trace-filters.ts";
import type { TraceFilters, TraceSort } from "../lib/trace-filters.ts";

export const Route = createFileRoute("/")({ component: TracesPage });

const OTLP_ADDRESS = `${LOOPBACK_HOST}:${OTLP_HTTP_DEFAULT_PORT}`;
const EXAMPLE_COMMAND = `telemetrygen traces --otlp-http --otlp-insecure --otlp-endpoint ${OTLP_ADDRESS} --traces 3 --child-spans 4`;
const SKELETON_NAME_WIDTHS = [90, 60, 75, 105, 85, 115, 95, 80, 110, 70, 88, 64, 100, 78];

const MAX_POINTS = 2000;
const HISTOGRAM_SERIES = [
  { name: "with errors", className: "bg-error" },
  { name: "without", className: "bg-field" },
];

interface PausedPage {
  list?: TraceList;
  histogram?: TraceHistogram | null;
  points?: TraceList;
}

function TracesPage() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const [filters, setFilters] = useState(search);
  const { data: liveList, isError } = useQuery(tracesQuery(filters));
  const { data: liveHistogram } = useQuery(traceHistogramQuery(filters));
  const [paused, setPaused] = useState<PausedPage | null>(null);
  const { data: livePoints } = useQuery({
    ...tracesQuery({ ...filters, sort: undefined, chart: undefined }, MAX_POINTS),
    enabled: filters.chart === "duration",
  });
  const livePage = { list: liveList, histogram: liveHistogram, points: livePoints };
  const { list, histogram, points } = paused ?? livePage;
  const [selection, setSelection] = useState<DurationSelection | null>(null);
  const traces = list?.traces;
  const seen = new Set(traces?.map(({ traceId }) => traceId));
  const newCount = liveList?.traces.filter(({ traceId }) => !seen.has(traceId)).length ?? 0;

  useShortcuts(selection ? { Escape: () => setSelection(null) } : {});

  function changeFilters(changed: TraceFilters) {
    setPaused(null);
    setSelection(null);
    setFilters(changed);
    void navigate({ search: changed, replace: true });
  }

  return (
    <Page
      path={<h1 className="font-semibold">Traces</h1>}
      aside={
        <span>
          Receiving on <span className="font-mono text-small">{OTLP_ADDRESS}</span>
        </span>
      }
      status={<Status traces={traces} isFiltered={isFiltering(filters)} isError={isError} />}
    >
      <TraceListToolbar
        filters={filters}
        onFiltersChange={changeFilters}
        isPaused={paused !== null}
        newCount={newCount}
        onPausedChange={(isPaused) => setPaused(isPaused ? livePage : null)}
      />
      {histogram && filters.chart === "duration" ? (
        <DurationChart
          traces={points?.traces ?? []}
          range={[histogram.from, histogram.to]}
          selection={selection}
          onSelect={setSelection}
          onOpen={({ traceId }) => void navigate({ to: "/traces/$traceId", params: { traceId } })}
        />
      ) : histogram ? (
        <TimeHistogram
          label="Traces over time"
          range={[histogram.from, histogram.to]}
          step={histogram.step}
          series={HISTOGRAM_SERIES}
          buckets={histogram.buckets.map(({ start, traces: count, failed }) => ({
            start,
            counts: [failed, count - failed],
          }))}
          onSelect={([from, to]) => changeFilters({ ...filters, last: undefined, from, to })}
        />
      ) : (
        histogram === undefined && <div className="h-18 shrink-0 border-b border-line" />
      )}
      {selection && (
        <CommonAttributes
          filters={filters}
          selection={selection}
          onFilter={(term) =>
            changeFilters({ ...filters, query: `${filters.query ?? ""} ${term}`.trim() })
          }
          onZoom={() =>
            changeFilters({ ...filters, last: undefined, from: selection.from, to: selection.to })
          }
          onClose={() => setSelection(null)}
        />
      )}
      <main className="min-h-0 flex-1 scroll-pt-7.25 overflow-auto">
        {isError && !traces ? (
          <Message title="Can't reach the API">
            Start it with <code className="font-mono">pnpm dev</code>. This page keeps trying.
          </Message>
        ) : traces?.length === 0 && isFiltering(filters) ? (
          <Message title="No matching traces">
            New ones appear here as they arrive.
            <button
              type="button"
              onClick={() => changeFilters({ ...NO_FILTERS, sort: filters.sort })}
              className="mt-3 block h-6.5 cursor-default rounded-md border border-field px-2.25 text-ink hover:bg-hover"
            >
              Clear filters
            </button>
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
          <TraceTable
            key={JSON.stringify(list?.filters)}
            traces={traces}
            sort={filters.sort}
            onSortChange={(sort) => changeFilters({ ...filters, sort })}
          />
        )}
      </main>
    </Page>
  );
}

interface StatusProps {
  traces?: TraceSummary[];
  isFiltered: boolean;
  isError: boolean;
}

function Status({ traces, isFiltered, isError }: StatusProps) {
  const failed = traces?.filter(({ errorCount }) => errorCount > 0).length ?? 0;
  return (
    <>
      {traces ? (
        <span>
          <span className="text-ink">{traces.length}</span> {isFiltered && "matching "}
          {traces.length === 1 ? "trace" : "traces"}
        </span>
      ) : (
        !isError && <span>Loading traces</span>
      )}
      {failed > 0 && <span className="text-error-ink">{failed} with errors</span>}
      {isError && <span className="text-error-ink">Can't reach the API, retrying</span>}
      <span className="ml-auto">Shows the first 100 {isFiltered ? "matches" : "traces"}</span>
    </>
  );
}

interface TraceTableProps {
  traces?: TraceSummary[];
  sort?: TraceSort;
  onSortChange: (sort: TraceSort) => void;
}

function TraceTable({ traces, sort = "start", onSortChange }: TraceTableProps) {
  function sortable(column: TraceSort) {
    return { isSorted: column === sort, onSort: () => onSortChange(column) };
  }

  return (
    <table className="w-full min-w-190 table-fixed [&_tr>:first-child]:ps-3.5 border-separate border-spacing-0 text-left tabular-nums [&_td]:h-7.75 [&_td]:border-b [&_td]:border-grid [&_td]:px-3">
      <thead className="text-small text-muted [&_th]:sticky [&_th]:top-0 [&_th]:z-10 [&_th]:h-7.25 [&_th]:border-b [&_th]:border-line [&_th]:bg-paper [&_th]:px-3 [&_th]:font-normal">
        <tr>
          <SortableHeader className="w-39.5" {...sortable("start")}>
            Started
          </SortableHeader>
          <th className="w-36">Service</th>
          <th>Trace</th>
          <SortableHeader className="w-43" isNumeric {...sortable("duration")}>
            Duration
          </SortableHeader>
          <SortableHeader className="w-36" isNumeric {...sortable("spans")}>
            Spans
          </SortableHeader>
          <SortableHeader className="w-43" {...sortable("errors")}>
            <span className="ps-5">Errors</span>
          </SortableHeader>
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

interface SortableHeaderProps {
  className: string;
  isNumeric?: boolean;
  isSorted: boolean;
  onSort: () => void;
  children: ReactNode;
}

function SortableHeader(props: SortableHeaderProps) {
  const { className, isNumeric = false, isSorted, onSort, children } = props;
  return (
    <th
      className={`${className} ${isNumeric ? "text-right" : ""}`}
      aria-sort={isSorted ? "descending" : undefined}
    >
      <button
        type="button"
        onClick={onSort}
        className={`group inline-flex cursor-default gap-1 hover:text-ink ${isNumeric ? "flex-row-reverse" : ""}`}
      >
        {children}
        <span aria-hidden="true" className={isSorted ? "" : "opacity-0 group-hover:opacity-40"}>
          ↓
        </span>
      </button>
    </th>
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
