import { Resizable, ResizablePanel } from "@ui-sdk/react/resizable";
import { createFileRoute } from "@tanstack/react-router";
import { useRef } from "react";
import { ClearData } from "#/components/clear-data.tsx";
import { DataTable, SkeletonCell, SkeletonRows, SortableHeader } from "#/components/data-table.tsx";
import { DetailsSkeleton } from "#/components/details.tsx";
import { ListStatus, Message, Page, ReceiverAddress, Unreachable } from "#/components/page.tsx";
import { QueryDetails } from "#/components/query-details.tsx";
import { ServiceName } from "#/components/service-name.tsx";
import { SidePanel } from "#/components/side-panel.tsx";
import { SparkArea } from "#/components/spark.tsx";
import { TimeRangeToggle } from "#/components/time-range-toggle.tsx";
import { SearchField, Separator, Toolbar } from "#/components/toolbar.tsx";
import { cn } from "#/lib/cn.ts";
import { formatCount, formatDuration } from "#/lib/format.ts";
import { parseQueryFilters } from "#/lib/overview-filters.ts";
import type { QueryFilters, QuerySort } from "#/lib/overview-filters.ts";
import { databaseQueriesQuery } from "#/lib/queries.ts";
import type { DatabaseQuery } from "#/lib/queries.ts";
import { useQueryState } from "#/lib/query-state.ts";
import { useRowKeys } from "#/lib/row-keys.ts";
import { useShortcuts } from "#/lib/shortcuts.ts";

export const Route = createFileRoute("/queries")({
  validateSearch: parseQueryFilters,
  component: QueriesPage,
});

const SKELETON_WIDTHS = [340, 260, 400, 310, 280, 360, 220, 380, 300, 250, 330, 290, 370, 240];

function QueriesPage() {
  const filters = Route.useSearch();
  const navigate = Route.useNavigate();
  const { query = "", sort = "total", selected: selectedId } = filters;
  const { data, isLoading, isError, isOutdated } = useQueryState(databaseQueriesQuery(filters));
  const words = query.toLowerCase().split(/\s+/);
  const queries = data?.queries
    .filter(({ text, system, service }) => {
      const searched = `${text} ${system} ${service}`.toLowerCase();
      return words.every((word) => searched.includes(word));
    })
    .sort((a, b) => valueOf(b, sort) - valueOf(a, sort) || a.text.localeCompare(b.text));
  const selected = data?.queries.find(({ id }) => id === selectedId);
  const isFiltered = query !== "" || filters.last !== undefined || filters.from !== undefined;

  function changeFilters(changed: QueryFilters) {
    void navigate({ search: changed, replace: true });
  }

  function select(id: string | undefined) {
    changeFilters({ ...filters, selected: id });
  }

  useShortcuts(selected ? { Escape: () => select(undefined) } : {});

  return (
    <Page
      section="queries"
      path={<h1 className="sr-only">Database queries</h1>}
      aside={<ReceiverAddress />}
      status={
        <ListStatus count={queries?.length} noun="query" plural="queries" isError={isError}>
          {data?.isCut && <span className="ms-auto">Counts the newest 10,000 calls only</span>}
        </ListStatus>
      }
    >
      <Toolbar>
        <SearchField
          label="Find queries"
          placeholder="Text, database or service"
          value={query}
          onValueChange={(value) => changeFilters({ ...filters, query: value || undefined })}
          onEnter={(input) => input.blur()}
        />
        <span className="ms-auto" />
        <TimeRangeToggle
          value={filters}
          onChange={(window) => changeFilters({ ...filters, ...window })}
          isPending={isOutdated}
        />
        <Separator />
        <ClearData onCleared={() => changeFilters({})} />
      </Toolbar>
      <Resizable autoSaveId="query-details" className="min-h-0 flex-1">
        <ResizablePanel id="queries" minSize="320px" className="min-w-0">
          <main className="@container h-full scroll-pt-7.25 overflow-auto">
            {isError && !data ? (
              <Unreachable />
            ) : queries?.length === 0 && isFiltered ? (
              <Message title="No matching queries">
                New ones appear here as they arrive.
                <button
                  type="button"
                  onClick={() => changeFilters({ sort: filters.sort })}
                  className="mt-3 block h-6.5 cursor-default rounded-md border border-field px-2.25 text-ink hover:bg-hover"
                >
                  Clear filters
                </button>
              </Message>
            ) : queries?.length === 0 ? (
              <Message title="No database queries">
                Calls to a database appear here, with the same query in one row whatever its values
                are.
              </Message>
            ) : (
              <QueryTable
                queries={queries}
                selectedId={selected?.id}
                sort={sort}
                onSelect={select}
                onSortChange={(changed) =>
                  changeFilters({ ...filters, sort: changed === "total" ? undefined : changed })
                }
              />
            )}
          </main>
        </ResizablePanel>
        {(selected || (isLoading && selectedId !== undefined)) && (
          <SidePanel size="440px">
            {selected ? (
              <QueryDetails key={selected.id} query={selected} onClose={() => select(undefined)} />
            ) : (
              <DetailsSkeleton />
            )}
          </SidePanel>
        )}
      </Resizable>
    </Page>
  );
}

function valueOf(query: DatabaseQuery, sort: QuerySort) {
  return sort === "repeats" ? query.mostRepeated.count : query[sort];
}

interface QueryTableProps {
  queries?: DatabaseQuery[];
  selectedId?: string;
  sort: QuerySort;
  onSelect: (id: string) => void;
  onSortChange: (sort: QuerySort) => void;
}

function QueryTable({ queries, selectedId, sort, onSelect, onSortChange }: QueryTableProps) {
  const body = useRef<HTMLTableSectionElement>(null);
  useRowKeys(body);

  function sortable(column: QuerySort) {
    return { isNumeric: true, isSorted: column === sort, onSort: () => onSortChange(column) };
  }

  return (
    <DataTable className="min-w-200">
      <thead>
        <tr>
          <th>Query</th>
          <th className="w-32">Service</th>
          <th className="hidden w-40 @5xl:table-cell">Over time</th>
          <SortableHeader className="w-20" {...sortable("count")}>
            Times
          </SortableHeader>
          <SortableHeader className="w-28" {...sortable("total")}>
            Total time
          </SortableHeader>
          <SortableHeader className="w-22" {...sortable("p95")}>
            p95
          </SortableHeader>
          <SortableHeader className="w-32" {...sortable("repeats")}>
            Most in a trace
          </SortableHeader>
        </tr>
      </thead>
      {queries ? (
        <tbody ref={body}>
          {queries.map((query) => (
            <tr
              key={query.id}
              className={cn("relative hover:bg-hover", query.id === selectedId && "bg-selected")}
            >
              <td className="truncate font-mono text-small">
                <button
                  type="button"
                  data-row
                  onClick={() => onSelect(query.id)}
                  className="block w-full cursor-default truncate text-start outline-none after:absolute after:inset-0 focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-focus"
                >
                  {query.text}
                </button>
              </td>
              <td>
                <ServiceName service={query.service} />
              </td>
              <td className="hidden @5xl:table-cell">
                <SparkArea
                  label="Calls over time"
                  counts={query.counts}
                  failedCounts={query.failedCounts}
                />
              </td>
              <td className="text-end">{formatCount(query.count)}</td>
              <td className="text-end font-medium">{formatDuration(query.total)}</td>
              <td className="text-end">{formatDuration(query.p95)}</td>
              <td className="text-end">{query.mostRepeated.count}</td>
            </tr>
          ))}
        </tbody>
      ) : (
        <SkeletonRows widths={SKELETON_WIDTHS}>
          {(width) => (
            <>
              <SkeletonCell width={width} />
              <SkeletonCell width={54} />
              <SkeletonCell width={136} className="hidden @5xl:table-cell" />
              <SkeletonCell width={24} isNumeric />
              <SkeletonCell width={44} isNumeric />
              <SkeletonCell width={44} isNumeric />
              <SkeletonCell width={20} isNumeric />
            </>
          )}
        </SkeletonRows>
      )}
    </DataTable>
  );
}
