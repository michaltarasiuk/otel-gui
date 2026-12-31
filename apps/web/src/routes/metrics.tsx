import { Resizable, ResizableHandle, ResizablePanel } from "@ui-sdk/react/resizable";
import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { ClearData } from "../components/clear-data.tsx";
import { MetricDetails } from "../components/metric-details.tsx";
import { Message, Page, ReceiverAddress } from "../components/page.tsx";
import { TimeRangeToggle } from "../components/time-range-toggle.tsx";
import { SearchField, Separator, Toolbar } from "../components/toolbar.tsx";
import { OTLP_ADDRESS } from "../lib/api.ts";
import { parseMetricFilters } from "../lib/metric-filters.ts";
import type { MetricFilters } from "../lib/metric-filters.ts";
import { metricsQuery } from "../lib/queries.ts";
import type { MetricSummary } from "../lib/queries.ts";
import { useRowKeys } from "../lib/row-keys.ts";

export const Route = createFileRoute("/metrics")({
  validateSearch: parseMetricFilters,
  component: MetricsPage,
});

function MetricsPage() {
  const filters = Route.useSearch();
  const navigate = Route.useNavigate();
  const { data: metrics, isError } = useQuery(metricsQuery());
  const [query, setQuery] = useState("");
  const words = query.toLowerCase().split(/\s+/);
  const found = metrics?.filter(({ name, description }) =>
    words.every((word) => `${name} ${description}`.toLowerCase().includes(word)),
  );
  const selected =
    filters.name === undefined ? metrics?.[0] : metrics?.find(({ name }) => name === filters.name);

  function changeFilters(changed: MetricFilters) {
    void navigate({ search: changed, replace: true });
  }

  return (
    <Page
      section="metrics"
      path={<h1 className="sr-only">Metrics</h1>}
      aside={<ReceiverAddress />}
      status={
        <>
          {metrics && (
            <span>
              <span className="text-ink">{found?.length}</span>{" "}
              {found?.length === 1 ? "metric" : "metrics"}
            </span>
          )}
          {isError && <span className="text-error-ink">Can't reach the API, retrying</span>}
        </>
      }
    >
      <Toolbar>
        <SearchField
          label="Find metrics"
          placeholder="Find by name or description"
          value={query}
          onValueChange={setQuery}
          onEnter={(input) => input.blur()}
        />
        <span className="ml-auto" />
        <TimeRangeToggle
          value={filters}
          onChange={(window) => changeFilters({ ...filters, ...window })}
        />
        <Separator />
        <ClearData onCleared={() => changeFilters({})} />
      </Toolbar>
      {isError && !metrics ? (
        <main className="min-h-0 flex-1 overflow-auto">
          <Message title="Can't reach the API">
            Start it with <code className="font-mono">pnpm dev</code>. This page keeps trying.
          </Message>
        </main>
      ) : metrics?.length === 0 ? (
        <main className="min-h-0 flex-1 overflow-auto">
          <Message title="No metrics yet">
            Send metrics to <code className="font-mono">http://{OTLP_ADDRESS}/v1/metrics</code>.
          </Message>
        </main>
      ) : (
        <Resizable autoSaveId="metrics" className="min-h-0 flex-1">
          <ResizablePanel id="metrics" defaultSize="320px" minSize="200px" className="min-w-0">
            <MetricList metrics={found ?? []} filters={filters} selected={selected?.name} />
          </ResizablePanel>
          <ResizableHandle
            aria-label="Resize the list"
            className="w-px bg-line focus-visible:bg-focus data-dragging:bg-focus data-hovering:bg-focus"
          />
          <ResizablePanel id="metric" minSize="420px" className="min-w-0">
            <main className="h-full">
              {selected ? (
                <MetricDetails
                  key={selected.name}
                  summary={selected}
                  filters={filters}
                  onFiltersChange={changeFilters}
                  onOpenTrace={(traceId, span) =>
                    void navigate({
                      to: "/traces/$traceId",
                      params: { traceId },
                      search: { span },
                    })
                  }
                />
              ) : (
                metrics && (
                  <Message title="Metric not found">
                    Nothing has sent {filters.name}. Choose another one from the list.
                  </Message>
                )
              )}
            </main>
          </ResizablePanel>
        </Resizable>
      )}
    </Page>
  );
}

interface MetricListProps {
  metrics: MetricSummary[];
  filters: MetricFilters;
  selected?: string;
}

function MetricList({ metrics, filters, selected }: MetricListProps) {
  const list = useRef<HTMLUListElement>(null);
  useRowKeys(list);

  return (
    <nav aria-label="Metrics" className="h-full overflow-auto">
      <ul ref={list}>
        {metrics.map(({ name, kind }) => (
          <li key={name}>
            <Link
              data-row
              to="/metrics"
              search={{ name, last: filters.last, from: filters.from, to: filters.to }}
              replace
              data-selected={name === selected || undefined}
              className="flex h-7.75 items-center gap-3 border-b border-grid px-3.5 hover:bg-hover data-selected:bg-selected"
            >
              <span className="min-w-0 flex-1 truncate font-mono text-small" title={name}>
                {name}
              </span>
              <span className="text-small text-muted">{kind}</span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
