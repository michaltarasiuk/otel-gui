import { createFileRoute, Link } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { CommonAttributes } from "#/components/common-attributes.tsx";
import { DataTable, SkeletonCell, SkeletonRows, SortableHeader } from "#/components/data-table.tsx";
import { DurationChart, DurationSkeleton } from "#/components/duration-chart.tsx";
import { Icon } from "#/components/icon.tsx";
import { ImportTraces } from "#/components/import-traces.tsx";
import { Message, Page, ReceiverAddress, SetupLink, Unreachable } from "#/components/page.tsx";
import { ServiceName } from "#/components/service-name.tsx";
import { HistogramSkeleton, TimeHistogram } from "#/components/time-histogram.tsx";
import { TraceListToolbar } from "#/components/trace-list-toolbar.tsx";
import { cn } from "#/lib/cn.ts";
import type { DurationSelection } from "#/lib/duration-chart.ts";
import { otlpAddress } from "#/lib/api.ts";
import { differs, useDraftFilters } from "#/lib/draft-filters.ts";
import { formatDuration, formatName, formatRecentTime, nanosToMillis } from "#/lib/format.ts";
import { countNew } from "#/lib/timeline.ts";
import type { Timeline } from "#/lib/timeline.ts";
import { pinsQuery, traceHistogramQuery, tracesQuery } from "#/lib/queries.ts";
import type { TraceList, TraceSummary } from "#/lib/queries.ts";
import { useQueryState } from "#/lib/query-state.ts";
import { useRowKeys } from "#/lib/row-keys.ts";
import { useSettled } from "#/lib/settled.ts";
import { useShortcuts } from "#/lib/shortcuts.ts";
import { isFiltering, NO_FILTERS } from "#/lib/trace-filters.ts";
import type { TraceFilters, TraceSort } from "#/lib/trace-filters.ts";

export const Route = createFileRoute("/_traces/")({ component: TracesPage });

const SKELETON_ROWS = 40;
const SKELETON_WIDTHS = [90, 60, 75, 105, 85, 115, 95, 80, 110, 70, 88, 64, 100, 78];

const MAX_POINTS = 2000;
const HISTOGRAM_SERIES = [
  { name: "with errors", className: "bg-error" },
  { name: "without", className: "bg-field" },
];

interface PausedPage {
  list?: TraceList;
  histogram?: Timeline | null;
  points?: TraceList;
}

function TracesPage() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const [paused, setPaused] = useState<PausedPage | null>(null);
  const [selection, setSelection] = useState<DurationSelection | null>(null);

  function forgetChoices() {
    setPaused(null);
    setSelection(null);
  }

  const [filters, setFilters] = useDraftFilters(search, {
    send: (changed) => void navigate({ search: changed, replace: true }),
    onReplaced: forgetChoices,
  });
  const query = useSettled(filters.query);
  const settledFilters = { ...filters, query };
  const isDuration = filters.chart === "duration";
  const { data: liveList, isError } = useQueryState(tracesQuery(settledFilters));
  const { data: liveHistogram, isLoading: isHistogramLoading } = useQueryState(
    traceHistogramQuery(settledFilters),
  );
  const { data: livePoints, isLoading: arePointsLoading } = useQueryState({
    ...tracesQuery({ ...settledFilters, sort: undefined, chart: undefined }, MAX_POINTS),
    enabled: isDuration,
  });
  const isChartLoading = isHistogramLoading || (isDuration && arePointsLoading);
  const { data: pins } = useQueryState(pinsQuery());
  const livePage = { list: liveList, histogram: liveHistogram, points: livePoints };
  const list = paused?.list ?? liveList;
  const histogram = paused?.histogram ?? liveHistogram;
  const points = paused?.points ?? livePoints;
  const traces = list?.traces;
  const shownFilters = paused ? undefined : liveList?.filters;

  useShortcuts(selection ? { Escape: () => setSelection(null) } : {});

  function changeFilters(changed: TraceFilters) {
    forgetChoices();
    setFilters(changed);
  }

  return (
    <Page
      section="traces"
      path={<h1 className="sr-only">Traces</h1>}
      aside={
        <>
          <ReceiverAddress />
          <ImportTraces />
        </>
      }
      status={<Status traces={traces} isFiltered={isFiltering(filters)} isError={isError} />}
    >
      <TraceListToolbar
        filters={filters}
        shownFilters={shownFilters}
        isChartLoading={isDuration && arePointsLoading}
        onFiltersChange={changeFilters}
        isPaused={paused !== null}
        newCount={paused ? countNew(paused.histogram, liveHistogram) : 0}
        onPausedChange={(isPaused) => setPaused(isPaused ? livePage : null)}
      />
      {histogram && isDuration && points ? (
        <DurationChart
          traces={points.traces}
          range={[histogram.from, histogram.to]}
          selection={selection}
          onSelect={setSelection}
          onOpen={({ traceId }) => void navigate({ to: "/traces/$traceId", params: { traceId } })}
        />
      ) : histogram && !isDuration ? (
        <TimeHistogram
          label="Traces over time"
          range={[histogram.from, histogram.to]}
          step={histogram.step}
          series={HISTOGRAM_SERIES}
          buckets={histogram.buckets}
          onSelect={([from, to]) => changeFilters({ ...filters, last: undefined, from, to })}
        />
      ) : !isChartLoading ? (
        <div className={cn("shrink-0 border-b border-line", isDuration ? "h-40" : "h-18")} />
      ) : isDuration ? (
        <DurationSkeleton />
      ) : (
        <HistogramSkeleton barCount={55} />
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
          <Unreachable />
        ) : traces?.length === 0 && isFiltering(filters) ? (
          <Message title="No matching traces">
            New ones appear here as they arrive.
            <button
              type="button"
              onClick={() =>
                changeFilters({ ...NO_FILTERS, sort: filters.sort, chart: filters.chart })
              }
              className="mt-3 block h-6.5 cursor-default rounded-md border border-field px-2.25 text-ink hover:bg-hover"
            >
              Clear filters
            </button>
          </Message>
        ) : traces?.length === 0 ? (
          <Message title="No traces yet">
            Send traces to <code className="font-mono">http://{otlpAddress}/v1/traces</code>.{" "}
            <SetupLink />
          </Message>
        ) : (
          <TraceTable
            list={list}
            pins={pins}
            sort={filters.sort}
            isSorting={differs(["sort"], filters, shownFilters)}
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
        !isError && <span className="appear-late">Loading traces</span>
      )}
      {failed > 0 && <span className="text-error-ink">{failed} with errors</span>}
      {isError && <span className="text-error-ink">Can't reach the API, retrying</span>}
      <span className="ms-auto">Shows the first 100 {isFiltered ? "matches" : "traces"}</span>
    </>
  );
}

interface TraceTableProps {
  list?: TraceList;
  pins?: Record<string, string>;
  sort?: TraceSort;
  isSorting: boolean;
  onSortChange: (sort: TraceSort) => void;
}

function TraceTable({ list, pins = {}, sort = "start", isSorting, onSortChange }: TraceTableProps) {
  function sortable(column: TraceSort) {
    return { isSorted: column === sort, isPending: isSorting, onSort: () => onSortChange(column) };
  }

  return (
    <DataTable className="min-w-190">
      <thead>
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
      {list ? (
        <TraceRows key={JSON.stringify(list.filters)} traces={list.traces} pins={pins} />
      ) : (
        <SkeletonRows widths={SKELETON_WIDTHS} count={SKELETON_ROWS}>
          {(width) => (
            <>
              <SkeletonCell width={78} />
              <SkeletonCell width={54} />
              <SkeletonCell width={width} />
              <SkeletonCell width={42} isNumeric />
              <SkeletonCell width={14} isNumeric />
              <td />
            </>
          )}
        </SkeletonRows>
      )}
    </DataTable>
  );
}

interface TraceRowsProps {
  traces: TraceSummary[];
  pins: Record<string, string>;
}

function TraceRows({ traces, pins }: TraceRowsProps) {
  const [listedAtFirst] = useState(() => new Set(traces.map(({ traceId }) => traceId)));
  const body = useRef<HTMLTableSectionElement>(null);

  useRowKeys(body);

  return (
    <tbody ref={body}>
      {traces.map((trace) => (
        <TraceRow
          key={trace.traceId}
          trace={trace}
          note={pins[trace.traceId]}
          hasJustArrived={!listedAtFirst.has(trace.traceId)}
        />
      ))}
    </tbody>
  );
}

interface TraceRowProps {
  trace: TraceSummary;
  note?: string;
  hasJustArrived: boolean;
}

function TraceRow({ trace, note, hasJustArrived }: TraceRowProps) {
  return (
    <tr className={cn("relative hover:bg-hover", hasJustArrived && "just-arrived")}>
      <td className="text-muted">{formatRecentTime(trace.startTimeUnixNano)}</td>
      <td>
        <ServiceName service={trace.service} />
      </td>
      <td className="truncate font-medium">
        {note !== undefined && (
          <span
            role="img"
            aria-label="Pinned"
            className="me-1 inline-block align-middle text-muted"
          >
            <Icon name="pin" size={14} />
          </span>
        )}
        <Link
          data-row
          to="/traces/$traceId"
          params={{ traceId: trace.traceId }}
          className="outline-none after:absolute after:inset-0 focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-focus"
        >
          {formatName(trace.name)}
        </Link>
        {note && <span className="ms-2.5 font-normal text-muted">{note}</span>}
      </td>
      <td className="text-end">{formatDuration(nanosToMillis(trace.durationNano))}</td>
      <td className="text-end">{trace.spanCount}</td>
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
