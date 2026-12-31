import { Resizable, ResizableHandle, ResizablePanel } from "@ui-sdk/react/resizable";
import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { SkeletonBox } from "skullet/react";
import { DataTable } from "../components/data-table.tsx";
import { LogDetails } from "../components/log-details.tsx";
import { LogLevel } from "../components/log-level.tsx";
import { LogToolbar } from "../components/log-toolbar.tsx";
import { Message, Page, ReceiverAddress } from "../components/page.tsx";
import { ServiceName } from "../components/service-name.tsx";
import { TimeHistogram } from "../components/time-histogram.tsx";
import { OTLP_ADDRESS } from "../lib/api.ts";
import { formatRecentTime } from "../lib/format.ts";
import { NO_LOG_FILTERS, parseLogFilters } from "../lib/log-filters.ts";
import type { LogFilters } from "../lib/log-filters.ts";
import { logHistogramQuery, logsQuery } from "../lib/queries.ts";
import type { Log } from "../lib/queries.ts";
import { useRowKeys } from "../lib/row-keys.ts";
import { useSettled } from "../lib/settled.ts";
import { useShortcuts } from "../lib/shortcuts.ts";
import { countNew } from "../lib/timeline.ts";
import type { Timeline } from "../lib/timeline.ts";

export const Route = createFileRoute("/logs")({
  validateSearch: parseLogFilters,
  component: LogsPage,
});

const MAX_LISTED = 500;
const SKELETON_WIDTHS = [220, 340, 180, 290, 260, 400, 210, 320, 240, 370, 200, 310, 280, 350];
const HISTOGRAM_SERIES = [
  { name: "errors", className: "bg-error" },
  { name: "warnings", className: "bg-yellow" },
  { name: "others", className: "bg-field" },
];

interface PausedPage {
  list?: { filters: LogFilters; logs: Log[] };
  histogram?: Timeline | null;
}

function LogsPage() {
  const filters = Route.useSearch();
  const navigate = Route.useNavigate();
  const [draft, setDraft] = useState(filters);
  const query = useSettled(draft.query);
  const settledFilters = { ...draft, query };
  const { data: liveList, isError } = useQuery(logsQuery(settledFilters));
  const { data: liveHistogram } = useQuery(logHistogramQuery(settledFilters));
  const [paused, setPaused] = useState<PausedPage | null>(null);
  const [selected, setSelected] = useState<Log | null>(null);
  const livePage = { list: liveList, histogram: liveHistogram };
  const list = paused?.list ?? liveList;
  const histogram = paused?.histogram ?? liveHistogram;
  const isFiltered = Object.values(draft).some((value) => value !== undefined);

  useShortcuts(selected ? { Escape: () => setSelected(null) } : {});

  function changeFilters(changed: LogFilters) {
    setPaused(null);
    setDraft(changed);
    void navigate({ search: changed, replace: true });
  }

  return (
    <Page
      section="logs"
      path={<h1 className="sr-only">Logs</h1>}
      aside={<ReceiverAddress />}
      status={<Status count={list?.logs.length} isFiltered={isFiltered} isError={isError} />}
    >
      <LogToolbar
        filters={draft}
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
      ) : (
        <div className="h-18 shrink-0 border-b border-line" />
      )}
      <Resizable autoSaveId="log-details" className="min-h-0 flex-1">
        <ResizablePanel id="logs" minSize="320px" className="min-w-0">
          <main className="h-full scroll-pt-7.25 overflow-auto">
            {isError && !list ? (
              <Message title="Can't reach the API">
                Start it with <code className="font-mono">pnpm dev</code>. This page keeps trying.
              </Message>
            ) : list?.logs.length === 0 && isFiltered ? (
              <Message title="No matching logs">
                New ones appear here as they arrive.
                <button
                  type="button"
                  onClick={() => changeFilters(NO_LOG_FILTERS)}
                  className="mt-3 block h-6.5 cursor-default rounded-md border border-field px-2.25 text-ink hover:bg-hover"
                >
                  Clear filters
                </button>
              </Message>
            ) : list?.logs.length === 0 ? (
              <Message title="No logs yet">
                Send logs to <code className="font-mono">http://{OTLP_ADDRESS}/v1/logs</code>.
              </Message>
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
                  <tbody aria-hidden="true" className="appear-late">
                    {SKELETON_WIDTHS.map((width) => (
                      <tr key={width}>
                        {[78, 50, 54, width].map((size) => (
                          <td key={size}>
                            <SkeletonBox width={size} height={9} />
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                )}
              </DataTable>
            )}
          </main>
        </ResizablePanel>
        {selected && (
          <>
            <ResizableHandle
              aria-label="Resize details"
              className="w-px bg-line focus-visible:bg-focus data-dragging:bg-focus data-hovering:bg-focus"
            />
            <ResizablePanel id="details" defaultSize="392px" minSize="280px" className="min-w-0">
              <LogDetails key={selected.id} log={selected} onClose={() => setSelected(null)} />
            </ResizablePanel>
          </>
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
          className={`relative hover:bg-hover ${log.id === selectedId ? "bg-selected" : ""} ${listedAtFirst.has(log.id) ? "" : "just-arrived"}`}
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
              className="cursor-default outline-none after:absolute after:inset-0 focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-focus"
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
}

function Status({ count, isFiltered, isError }: StatusProps) {
  return (
    <>
      {count === undefined ? (
        !isError && <span>Loading logs</span>
      ) : (
        <span>
          <span className="text-ink">{count}</span> {isFiltered && "matching "}
          {count === 1 ? "log" : "logs"}
        </span>
      )}
      {isError && <span className="text-error-ink">Can't reach the API, retrying</span>}
      <span className="ml-auto">
        Shows the newest {MAX_LISTED} {isFiltered ? "matches" : "logs"}
      </span>
    </>
  );
}
