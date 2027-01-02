import { Resizable, ResizablePanel } from "@ui-sdk/react/resizable";
import { ToggleGroup } from "@ui-sdk/react/toggle";
import { createFileRoute } from "@tanstack/react-router";
import { CallTable } from "#/components/call-table.tsx";
import { ClearData } from "#/components/clear-data.tsx";
import {
  ListStatus,
  Loading,
  Message,
  Page,
  ReceiverAddress,
  Unreachable,
} from "#/components/page.tsx";
import { ServiceDetails, ServiceDetailsSkeleton } from "#/components/service-details.tsx";
import { ServiceMap } from "#/components/service-map.tsx";
import { ServiceName } from "#/components/service-name.tsx";
import { SidePanel } from "#/components/side-panel.tsx";
import { TimeRangeToggle } from "#/components/time-range-toggle.tsx";
import { Separator, Toolbar, ToolbarToggle } from "#/components/toolbar.tsx";
import { parseServiceFilters } from "#/lib/overview-filters.ts";
import type { ServiceFilters } from "#/lib/overview-filters.ts";
import { callsQuery, serviceMapQuery } from "#/lib/queries.ts";
import { useQueryState } from "#/lib/query-state.ts";
import { useShortcuts } from "#/lib/shortcuts.ts";

export const Route = createFileRoute("/services")({
  validateSearch: parseServiceFilters,
  component: ServicesPage,
});

function ServicesPage() {
  const filters = Route.useSearch();
  const navigate = Route.useNavigate();
  const { data: rows, isLoading, isError, isOutdated } = useQueryState(callsQuery(filters));
  const isMap = filters.view === "map" && rows?.length !== 0;
  const { isOutdated: isMapOutdated } = useQueryState({
    ...serviceMapQuery(filters),
    enabled: isMap,
  });
  const selected = rows?.find(({ name }) => name === filters.service)?.name;

  function changeFilters(changed: ServiceFilters) {
    void navigate({ search: changed, replace: true });
  }

  function select(service: string | undefined) {
    changeFilters({ ...filters, service, before: undefined, after: undefined });
  }

  useShortcuts(selected === undefined ? {} : { Escape: () => select(undefined) });

  return (
    <Page
      section="services"
      path={<h1 className="sr-only">Services</h1>}
      aside={<ReceiverAddress />}
      status={<ListStatus count={rows?.length} noun="service" isError={isError} />}
    >
      <Toolbar>
        <ToggleGroup
          aria-label="View"
          deselectable={false}
          value={[filters.view ?? "table"]}
          onValueChange={([view]) =>
            changeFilters({ ...filters, view: view === "map" ? view : undefined })
          }
          className="flex items-center gap-0.5"
        >
          <ToolbarToggle value="table" title="Requests and messages each service handled">
            Table
          </ToolbarToggle>
          <ToolbarToggle value="map" title="Which service calls which">
            Map
          </ToolbarToggle>
        </ToggleGroup>
        <span className="ms-auto" />
        <TimeRangeToggle
          value={filters}
          onChange={(window) => changeFilters({ ...filters, ...window })}
          isPending={isOutdated || (isMap && isMapOutdated)}
        />
        <Separator />
        <ClearData onCleared={() => changeFilters({})} />
      </Toolbar>
      <Resizable autoSaveId="service-details" className="min-h-0 flex-1">
        <ResizablePanel id="services" minSize="320px" className="min-w-0">
          <main className="@container h-full scroll-pt-7.25 overflow-auto">
            {isError && !rows ? (
              <Unreachable />
            ) : rows?.length === 0 ? (
              <Message title="No calls in this time">
                Services appear here when they handle a request or a message.
              </Message>
            ) : isMap ? (
              <LiveMap filters={filters} selected={selected} onSelect={select} />
            ) : (
              <CallTable
                firstColumn="Service"
                rows={rows}
                selected={selected}
                serviceOf={({ name }) => name}
                sort={filters.sort ?? "calls"}
                onSortChange={(sort) =>
                  changeFilters({ ...filters, sort: sort === "calls" ? undefined : sort })
                }
                renderName={({ name }) => (
                  <button
                    type="button"
                    data-row
                    onClick={() => select(name)}
                    className="flex max-w-full cursor-default font-medium outline-none after:absolute after:inset-0 focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-focus"
                  >
                    <ServiceName service={name} />
                  </button>
                )}
              />
            )}
          </main>
        </ResizablePanel>
        {(selected !== undefined || (isLoading && filters.service !== undefined)) && (
          <SidePanel size="600px">
            {selected === undefined ? (
              <ServiceDetailsSkeleton />
            ) : (
              <ServiceDetails
                key={selected}
                service={selected}
                filters={filters}
                onFiltersChange={changeFilters}
                onClose={() => select(undefined)}
              />
            )}
          </SidePanel>
        )}
      </Resizable>
    </Page>
  );
}

interface LiveMapProps {
  filters: ServiceFilters;
  selected?: string;
  onSelect: (service: string) => void;
}

function LiveMap({ filters, selected, onSelect }: LiveMapProps) {
  const { data: map, isError } = useQueryState(serviceMapQuery(filters));
  if (map) return <ServiceMap map={map} selected={selected} onSelect={onSelect} />;
  if (isError) return <Unreachable />;

  return <Loading label="Loading the service map" className="appear-late h-full" />;
}
