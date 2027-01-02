import { Resizable, ResizablePanel } from "@ui-sdk/react/resizable";
import { createFileRoute } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { DataTable, SkeletonCell, SkeletonRows } from "#/components/data-table.tsx";
import { LogDetails } from "#/components/log-details.tsx";
import { LogLevel } from "#/components/log-level.tsx";
import { LogPatternDetails, LogPatternTable } from "#/components/log-patterns.tsx";
import { LogToolbar } from "#/components/log-toolbar.tsx";
import { Message, Page, ReceiverAddress, SetupLink, Unreachable } from "#/components/page.tsx";
import { ServiceName } from "#/components/service-name.tsx";
import { SidePanel } from "#/components/side-panel.tsx";
import { HistogramSkeleton, TimeHistogram } from "#/components/time-histogram.tsx";
import { otlpAddress } from "#/lib/api.ts";
import { cn } from "#/lib/cn.ts";
import { useDraftFilters } from "#/lib/draft-filters.ts";
import { formatRecentTime } from "#/lib/format.ts";
import { NO_LOG_FILTERS, parseLogFilters } from "#/lib/log-filters.ts";
import type { LogFilters } from "#/lib/log-filters.ts";
import { logHistogramQuery, logPatternsQuery, logsQuery } from "#/lib/queries.ts";
import type { Log, LogPattern } from "#/lib/queries.ts";
import { useQueryState } from "#/lib/query-state.ts";
import { useRowKeys } from "#/lib/row-keys.ts";
import { useSettled } from "#/lib/settled.ts";
import { useShortcuts } from "#/lib/shortcuts.ts";
import { countNew } from "#/lib/timeline.ts";
import type { Timeline } from "#/lib/timeline.ts";

export const Route = createFileRoute("/logs")({
  validateSearch: parseLogFilters,
  component: LogsPage,
});

const MAX_LISTED = 500;
const SKELETON_ROWS = 40;
const SKELETON_WIDTHS = [220, 340, 180, 290, 260, 400, 210, 320, 240, 370, 200, 310, 280, 350];
const HISTOGRAM_SERIES = [
  { name: "errors", className: "bg-error" },
  { name: "warnings", className: "bg-yellow" },
  { name: "others", className: "bg-field" },
];

interface PausedPage {
  list?: { filters: LogFilters; logs: Log[] };
  histogram?: Timeline | null;
  similar?: { patterns: LogPattern[]; isCut: boolean };
}

function LogsPage() {
  const filters = Route.useSearch();
  const navigate = Route.useNavigate();
  const [paused, setPaused] = useState<PausedPage | null>(null);
  const [selected, setSelected] = useState<Log | null>(null);
  const [selectedPattern, setSelectedPattern] = useState<string>();

  function closeDetails() {
    setSelected(null);
    setSelectedPattern(undefined);
  }

  function forgetChoices() {
    setPaused(null);
    closeDetails();
  }

  const [draft, setDraft] = useDraftFilters(filters, {
    send: (changed) => void navigate({ search: changed, replace: true }),
    onReplaced: forgetChoices,
  });
  const query = useSettled(draft.query);
  const settledFilters = { ...draft, query };
  const isGrouped = draft.similar ?? false;
  const listQuery = useQueryState({ ...logsQuery(settledFilters), enabled: !isGrouped });
  const similarQuery = useQueryState({ ...logPatternsQuery(settledFilters), enabled: isGrouped });
  const { isError } = isGrouped ? similarQuery : listQuery;
  const liveList = listQuery.data;
  const { data: liveHistogram, isLoading: isHistogramLoading } = useQueryState(
    logHistogramQuery(settledFilters),
  );
  const livePage = { list: liveList, histogram: liveHistogram, similar: similarQuery.data };
  const list = paused?.list ?? liveList;
  const histogram = paused?.histogram ?? liveHistogram;
  const similar = paused?.similar ?? similarQuery.data;
  const liveFilters = isGrouped ? similarQuery.data?.filters : liveList?.filters;
  const pattern = isGrouped
    ? similar?.patterns.find(({ id }) => id === selectedPattern)
    : undefined;
  const count = isGrouped ? similar?.patterns.length : list?.logs.length;
  const isFiltered = Object.values({ ...draft, similar: undefined }).some(
    (value) => value !== undefined,
  );

  useShortcuts(selected || pattern ? { Escape: closeDetails } : {});

  function changeFilters(changed: LogFilters) {
    forgetChoices();
    setDraft(changed);
  }

  return (
    <Page
      section="logs"
      path={<h1 className="sr-only">Logs</h1>}
      aside={<ReceiverAddress />}
      status={
        <Status
          count={count}
          isFiltered={isFiltered}
          isError={isError}
          isGrouped={isGrouped}
          isCut={similar?.isCut ?? false}
        />
      }
    >
      <LogToolbar
        filters={draft}
        shownFilters={paused ? undefined : liveFilters}
        onFiltersChange={changeFilters}
        isPaused={paused !== null}
        newCount={paused ? countNew(paused.histogram, liveHistogram) : 0}
        onPausedChange={(isPaused) => setPaused(isPaused ? livePage : null)}
      />
      {histogram ? (
        <TimeHistogram
          label="Logs over time"
          range={[histogram.from, histogram.to]}
          step={histogram.step}
          series={HISTOGRAM_SERIES}
          buckets={histogram.buckets}
          onSelect={([from, to]) => changeFilters({ ...draft, last: undefined, from, to })}
        />
      ) : isHistogramLoading ? (
        <HistogramSkeleton barCount={70} />
      ) : (
        <div className="h-18 shrink-0 border-b border-line" />
      )}
      <Resizable autoSaveId="log-details" className="min-h-0 flex-1">
        <ResizablePanel id="logs" minSize="320px" className="min-w-0">
          <main className="@container h-full scroll-pt-7.25 overflow-auto">
            {isError && count === undefined ? (
              <Unreachable />
            ) : count === 0 && isFiltered ? (
              <Message title="No matching logs">
                New ones appear here as they arrive.
                <button
                  type="button"
                  onClick={() => changeFilters({ ...NO_LOG_FILTERS, similar: draft.similar })}
                  className="mt-3 block h-6.5 cursor-default rounded-md border border-field px-2.25 text-ink hover:bg-hover"
                >
                  Clear filters
                </button>
              </Message>
            ) : count === 0 ? (
              <Message title="No logs yet">
                Send logs to <code className="font-mono">http://{otlpAddress}/v1/logs</code>.{" "}
                <SetupLink />
              </Message>
            ) : isGrouped ? (
              <LogPatternTable
                patterns={similar?.patterns}
                selectedId={pattern?.id}
                onSelect={setSelectedPattern}
              />
            ) : (
              <DataTable className="min-w-150">
                <thead>
                  <tr>
                    <th className="w-39.5">Time</th>
                    <th className="w-26">Level</th>
                    <th className="w-32">Service</th>
                    <th>Message</th>
                  </tr>
                </thead>
                {list ? (
                  <LogRows
                    key={JSON.stringify(list.filters)}
                    logs={list.logs}
                    selectedId={selected?.id}
                    onSelect={setSelected}
                  />
                ) : (
                  <SkeletonRows widths={SKELETON_WIDTHS} count={SKELETON_ROWS}>
                    {(width) => (
                      <>
                        <SkeletonCell width={78} />
                        <SkeletonCell width={50} />
                        <SkeletonCell width={54} />
                        <SkeletonCell width={width} />
                      </>
                    )}
                  </SkeletonRows>
                )}
              </DataTable>
            )}
          </main>
        </ResizablePanel>
        {selected && (
          <SidePanel size="392px">
            <LogDetails key={selected.id} log={selected} onClose={closeDetails} />
          </SidePanel>
        )}
        {pattern && (
          <SidePanel size="440px">
            <LogPatternDetails key={pattern.id} pattern={pattern} onClose={closeDetails} />
          </SidePanel>
        )}
      </Resizable>
    </Page>
  );
}

interface LogRowsProps {
  logs: Log[];
  selectedId?: number;
  onSelect: (log: Log) => void;
}

function LogRows({ logs, selectedId, onSelect }: LogRowsProps) {
  const [listedAtFirst] = useState(() => new Set(logs.map(({ id }) => id)));
  const body = useRef<HTMLTableSectionElement>(null);
  useRowKeys(body);

  return (
    <tbody ref={body}>
      {logs.map((log) => (
        <tr
          key={log.id}
          className={cn(
            "relative hover:bg-hover",
            log.id === selectedId && "bg-selected",
            !listedAtFirst.has(log.id) && "just-arrived",
          )}
        >
          <td className="text-muted">{formatRecentTime(log.timeUnixNano)}</td>
          <td>
            <LogLevel severity={log.severity} />
          </td>
          <td>
            <ServiceName service={log.service} />
          </td>
          <td className="truncate font-mono text-small">
            <button
              type="button"
              data-row
              onClick={() => onSelect(log)}
              className="block w-full cursor-default truncate text-start outline-none after:absolute after:inset-0 focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-focus"
            >
              {log.body || log.eventName}
            </button>
          </td>
        </tr>
      ))}
    </tbody>
  );
}

interface StatusProps {
  count?: number;
  isFiltered: boolean;
  isError: boolean;
  isGrouped: boolean;
  isCut: boolean;
}

function Status({ count, isFiltered, isError, isGrouped, isCut }: StatusProps) {
  const noun = isGrouped ? "message" : "log";
  return (
    <>
      {count === undefined ? (
        !isError && <span className="appear-late">Loading logs</span>
      ) : (
        <span>
          <span className="text-ink">{count}</span> {isFiltered && "matching "}
          {count === 1 ? noun : `${noun}s`}
        </span>
      )}
      {isError && <span className="text-error-ink">Can't reach the API, retrying</span>}
      <span className="ms-auto">
        {!isGrouped && `Shows the newest ${MAX_LISTED} ${isFiltered ? "matches" : "logs"}`}
        {isCut && "Counts the newest 5000 logs only"}
      </span>
    </>
  );
}
