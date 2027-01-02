import { Resizable, ResizableHandle, ResizablePanel } from "@ui-sdk/react/resizable";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { SkeletonBox } from "skullet/react";
import { ClearData } from "#/components/clear-data.tsx";
import { MetricDetails, MetricSkeleton } from "#/components/metric-details.tsx";
import {
  ListStatus,
  Message,
  Page,
  ReceiverAddress,
  SetupLink,
  Unreachable,
} from "#/components/page.tsx";
import { TimeRangeToggle } from "#/components/time-range-toggle.tsx";
import { SearchField, Separator, Toolbar } from "#/components/toolbar.tsx";
import { otlpAddress } from "#/lib/api.ts";
import { parseMetricFilters } from "#/lib/metric-filters.ts";
import type { MetricFilters } from "#/lib/metric-filters.ts";
import { metricsQuery } from "#/lib/queries.ts";
import type { MetricSummary } from "#/lib/queries.ts";
import { useQueryState } from "#/lib/query-state.ts";
import { useRowKeys } from "#/lib/row-keys.ts";

export const Route = createFileRoute("/metrics")({
  validateSearch: parseMetricFilters,
  component: MetricsPage,
});

const SKELETON_WIDTHS = [150, 180, 130, 90, 160, 110];

function MetricsPage() {
  const filters = Route.useSearch();
  const navigate = Route.useNavigate();
  const { data: metrics, isError } = useQueryState(metricsQuery());
  const [query, setQuery] = useState("");
  const words = query.toLowerCase().split(/\s+/);
  const found = metrics?.filter(({ name, description }) =>
    words.every((word) => `${name} ${description}`.toLowerCase().includes(word)),
  );
  const selected =
    filters.name === undefined
      ? found?.[0]
      : found?.find(({ name, kind }) => name === filters.name && kind === (filters.kind ?? kind));

  function changeFilters(changed: MetricFilters) {
    void navigate({ search: changed, replace: true });
  }

  return (
    <Page
      section="metrics"
      path={<h1 className="sr-only">Metrics</h1>}
      aside={<ReceiverAddress />}
      status={<ListStatus count={found?.length} noun="metric" isError={isError} />}
    >
      <Toolbar>
        <SearchField
          label="Find metrics"
          placeholder="Find by name or description"
          value={query}
          onValueChange={setQuery}
          onEnter={(input) => input.blur()}
        />
        <span className="ms-auto" />
        <TimeRangeToggle
          value={filters}
          onChange={(window) => changeFilters({ ...filters, ...window })}
        />
        <Separator />
        <ClearData onCleared={() => changeFilters({})} />
      </Toolbar>
      {isError && !metrics ? (
        <main className="min-h-0 flex-1 overflow-auto">
          <Unreachable />
        </main>
      ) : metrics?.length === 0 ? (
        <main className="min-h-0 flex-1 overflow-auto">
          <Message title="No metrics yet">
            Send metrics to <code className="font-mono">http://{otlpAddress}/v1/metrics</code>.{" "}
            <SetupLink />
          </Message>
        </main>
      ) : (
        <Resizable autoSaveId="metrics" className="min-h-0 flex-1">
          <ResizablePanel id="metrics" defaultSize="320px" minSize="200px" className="min-w-0">
            {found ? (
              <MetricList metrics={found} filters={filters} selected={selected} />
            ) : (
              <MetricListSkeleton />
            )}
          </ResizablePanel>
          <ResizableHandle
            aria-label="Resize the list"
            className="w-px bg-line focus-visible:bg-focus data-dragging:bg-focus data-hovering:bg-focus"
          />
          <ResizablePanel id="metric" minSize="420px" className="min-w-0">
            <main className="h-full">
              {!metrics ? (
                <MetricSkeleton />
              ) : selected ? (
                <MetricDetails
                  key={`${selected.name} ${selected.kind}`}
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
              ) : found?.length === 0 ? (
                <Message title="No matching metrics">
                  <button type="button" onClick={() => setQuery("")} className="underline">
                    Clear the search
                  </button>
                </Message>
              ) : (
                <Message title="Metric not found">
                  {query === ""
                    ? `Nothing has sent ${filters.name}.`
                    : `${filters.name} doesn't match the search.`}{" "}
                  Choose another one from the list.
                </Message>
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
  selected?: MetricSummary;
}

function MetricList({ metrics, filters, selected }: MetricListProps) {
  const list = useRef<HTMLUListElement>(null);
  useRowKeys(list);

  return (
    <nav aria-label="Metrics" className="h-full overflow-auto">
      <ul ref={list}>
        {metrics.map(({ name, kind }) => (
          <li key={`${name} ${kind}`}>
            <Link
              data-row
              to="/metrics"
              search={{ name, kind, last: filters.last, from: filters.from, to: filters.to }}
              replace
              data-selected={(name === selected?.name && kind === selected.kind) || undefined}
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

function MetricListSkeleton() {
  return (
    <div aria-hidden="true" className="appear-late">
      {SKELETON_WIDTHS.map((width) => (
        <div key={width} className="flex h-7.75 items-center border-b border-grid px-3.5">
          <SkeletonBox width={width} height={9} />
          <SkeletonBox width={44} height={9} className="ms-auto" />
        </div>
      ))}
    </div>
  );
}
