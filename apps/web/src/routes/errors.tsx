import { Resizable, ResizablePanel } from "@ui-sdk/react/resizable";
import { createFileRoute } from "@tanstack/react-router";
import { useRef } from "react";
import { ClearData } from "#/components/clear-data.tsx";
import { DataTable, SkeletonCell, SkeletonRows, SortableHeader } from "#/components/data-table.tsx";
import { DetailsSkeleton } from "#/components/details.tsx";
import { ErrorDetails } from "#/components/error-details.tsx";
import { NotifyToggle } from "#/components/new-errors.tsx";
import { ListStatus, Message, Page, ReceiverAddress, Unreachable } from "#/components/page.tsx";
import { ServiceName } from "#/components/service-name.tsx";
import { SidePanel } from "#/components/side-panel.tsx";
import { SparkArea } from "#/components/spark.tsx";
import { TimeRangeToggle } from "#/components/time-range-toggle.tsx";
import { SearchField, Separator, Toolbar } from "#/components/toolbar.tsx";
import { cn } from "#/lib/cn.ts";
import { formatRecentTime } from "#/lib/format.ts";
import { parseErrorFilters } from "#/lib/overview-filters.ts";
import type { ErrorFilters, ErrorSort } from "#/lib/overview-filters.ts";
import { errorsQuery } from "#/lib/queries.ts";
import type { ErrorGroup } from "#/lib/queries.ts";
import { useQueryState } from "#/lib/query-state.ts";
import { useRowKeys } from "#/lib/row-keys.ts";
import { useShortcuts } from "#/lib/shortcuts.ts";

export const Route = createFileRoute("/errors")({
  validateSearch: parseErrorFilters,
  component: ErrorsPage,
});

const SKELETON_WIDTHS = [340, 260, 400, 310, 280, 360];

function ErrorsPage() {
  const filters = Route.useSearch();
  const navigate = Route.useNavigate();
  const { query = "", sort = "last", error: selectedId } = filters;
  const { data, isLoading, isError, isOutdated } = useQueryState(errorsQuery(filters));
  const words = query.toLowerCase().split(/\s+/);
  const errors = data?.errors
    .filter(({ type, message, service, operation }) => {
      const text = `${type} ${message} ${service} ${operation}`.toLowerCase();
      return words.every((word) => text.includes(word));
    })
    .sort((a, b) =>
      sort === "count" ? b.count - a.count : Number(BigInt(b.lastSeen) - BigInt(a.lastSeen)),
    );
  const selected = data?.errors.find(({ id }) => id === selectedId);
  const isFiltered = query !== "" || filters.last !== undefined || filters.from !== undefined;

  function changeFilters(changed: ErrorFilters) {
    void navigate({ search: changed, replace: true });
  }

  function select(error: string | undefined) {
    changeFilters({ ...filters, error });
  }

  useShortcuts(selected ? { Escape: () => select(undefined) } : {});

  return (
    <Page
      section="errors"
      path={<h1 className="sr-only">Errors</h1>}
      aside={<ReceiverAddress />}
      status={
        <ListStatus count={errors?.length} noun="error" isError={isError}>
          {data?.isCut && <span className="ms-auto">Counts the newest 5000 failures only</span>}
        </ListStatus>
      }
    >
      <Toolbar>
        <SearchField
          label="Find errors"
          placeholder="Message, type or service"
          value={query}
          onValueChange={(value) => changeFilters({ ...filters, query: value || undefined })}
          onEnter={(input) => input.blur()}
        />
        <span className="ms-auto" />
        <NotifyToggle />
        <TimeRangeToggle
          value={filters}
          onChange={(window) => changeFilters({ ...filters, ...window })}
          isPending={isOutdated}
        />
        <Separator />
        <ClearData onCleared={() => changeFilters({})} />
      </Toolbar>
      <Resizable autoSaveId="error-details" className="min-h-0 flex-1">
        <ResizablePanel id="errors" minSize="320px" className="min-w-0">
          <main className="h-full scroll-pt-7.25 overflow-auto">
            {isError && !data ? (
              <Unreachable />
            ) : errors?.length === 0 && isFiltered ? (
              <Message title="No matching errors">
                New ones appear here as they arrive.
                <button
                  type="button"
                  onClick={() => changeFilters({ sort: filters.sort })}
                  className="mt-3 block h-6.5 cursor-default rounded-md border border-field px-2.25 text-ink hover:bg-hover"
                >
                  Clear filters
                </button>
              </Message>
            ) : errors?.length === 0 ? (
              <Message title="No errors">
                Spans that fail appear here, with the same error in one row.
              </Message>
            ) : (
              <ErrorTable
                errors={errors}
                selectedId={selected?.id}
                sort={sort}
                onSelect={select}
                onSortChange={(changed) =>
                  changeFilters({ ...filters, sort: changed === "last" ? undefined : changed })
                }
              />
            )}
          </main>
        </ResizablePanel>
        {(selected || (isLoading && selectedId !== undefined)) && (
          <SidePanel size="440px">
            {selected ? (
              <ErrorDetails key={selected.id} error={selected} onClose={() => select(undefined)} />
            ) : (
              <DetailsSkeleton />
            )}
          </SidePanel>
        )}
      </Resizable>
    </Page>
  );
}

interface ErrorTableProps {
  errors?: ErrorGroup[];
  selectedId?: string;
  sort: ErrorSort;
  onSelect: (id: string) => void;
  onSortChange: (sort: ErrorSort) => void;
}

function ErrorTable({ errors, selectedId, sort, onSelect, onSortChange }: ErrorTableProps) {
  const body = useRef<HTMLTableSectionElement>(null);
  useRowKeys(body);

  return (
    <DataTable className="min-w-190">
      <thead>
        <tr>
          <th>Error</th>
          <th className="w-28">Service</th>
          <th className="w-28">Over time</th>
          <SortableHeader
            className="w-18"
            isNumeric
            isSorted={sort === "count"}
            onSort={() => onSortChange("count")}
          >
            Times
          </SortableHeader>
          <th className="w-18 text-end">Traces</th>
          <SortableHeader
            className="w-36"
            isSorted={sort === "last"}
            onSort={() => onSortChange("last")}
          >
            Last seen
          </SortableHeader>
        </tr>
      </thead>
      {errors ? (
        <tbody ref={body}>
          {errors.map(
            ({ id, type, message, operation, service, counts, count, traceCount, lastSeen }) => (
              <tr
                key={id}
                className={cn("relative hover:bg-hover", id === selectedId && "bg-selected")}
              >
                <td className="truncate">
                  <button
                    type="button"
                    data-row
                    onClick={() => onSelect(id)}
                    className="block w-full cursor-default truncate text-start outline-none after:absolute after:inset-0 focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-focus"
                  >
                    <span className="font-medium text-error-ink">{type}</span>{" "}
                    {message || operation}
                  </button>
                </td>
                <td>
                  <ServiceName service={service} />
                </td>
                <td>
                  <SparkArea label="Failures over time" counts={counts} failedCounts={counts} />
                </td>
                <td className="text-end font-medium">{count}</td>
                <td className="text-end">{traceCount}</td>
                <td className="text-muted">{formatRecentTime(lastSeen)}</td>
              </tr>
            ),
          )}
        </tbody>
      ) : (
        <SkeletonRows widths={SKELETON_WIDTHS}>
          {(width) => (
            <>
              <SkeletonCell width={width} />
              <SkeletonCell width={54} />
              <SkeletonCell width={88} />
              <SkeletonCell width={20} isNumeric />
              <SkeletonCell width={20} isNumeric />
              <SkeletonCell width={78} />
            </>
          )}
        </SkeletonRows>
      )}
    </DataTable>
  );
}
