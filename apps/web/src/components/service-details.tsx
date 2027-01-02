import { noop } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { SkeletonBox } from "skullet/react";
import { attributeTerm, wordTerm } from "#/lib/attributes.ts";
import type { CallSort, ServiceFilters } from "#/lib/overview-filters.ts";
import { callsQuery, versionsQuery } from "#/lib/queries.ts";
import { useQueryState } from "#/lib/query-state.ts";
import { CallTable } from "./call-table.tsx";
import { DetailsHeader, Empty } from "./details.tsx";
import { VersionComparison } from "./version-comparison.tsx";

interface ServiceDetailsProps {
  service: string;
  filters: ServiceFilters;
  onFiltersChange: (filters: ServiceFilters) => void;
  onClose: () => void;
}

export function ServiceDetails(props: ServiceDetailsProps) {
  const { service, filters, onFiltersChange, onClose } = props;
  const { last, from, to, before, after } = filters;
  const window = { last, from, to };
  const [sort, setSort] = useState<CallSort>("calls");
  const { data: rows, isError } = useQueryState(callsQuery(filters, service));
  const { data: versions, isError: areVersionsMissing } = useQueryState(
    versionsQuery(filters, service),
  );
  const [previous, newest] = versions?.slice(-2) ?? [];
  const isComparing = before !== undefined && after !== undefined;
  const ownTraces = attributeTerm("service.name", service) ?? service;

  return (
    <section aria-label="Service details" className="@container h-full overflow-auto">
      <DetailsHeader title="Operations" service={service} onClose={onClose} />
      <nav aria-label="Data of this service" className="flex gap-4 px-3.5 pt-0.5 pb-2.5">
        <Link to="/" search={{ query: ownTraces, ...window }} className="underline">
          Traces
        </Link>
        <Link to="/logs" search={{ service, ...window }} className="underline">
          Logs
        </Link>
        <Link to="/errors" search={{ query: service, ...window }} className="underline">
          Errors
        </Link>
        {(isComparing || (previous && newest)) && (
          <button
            type="button"
            onClick={() =>
              onFiltersChange({
                ...filters,
                before: isComparing ? undefined : previous?.version,
                after: isComparing ? undefined : newest?.version,
              })
            }
            className="ms-auto underline"
          >
            {isComparing ? "Show all operations" : "Compare versions"}
          </button>
        )}
      </nav>
      {(isComparing ? areVersionsMissing && !versions : isError && !rows) ? (
        <Empty>Couldn't load the operations, retrying.</Empty>
      ) : isComparing ? (
        <VersionComparison
          versions={versions}
          before={before}
          after={after}
          onChange={(changedBefore, changedAfter) =>
            onFiltersChange({ ...filters, before: changedBefore, after: changedAfter })
          }
        />
      ) : (
        <CallTable
          firstColumn="Operation"
          rows={rows}
          serviceOf={() => service}
          sort={sort}
          onSortChange={setSort}
          renderName={({ name }) => (
            <Link
              data-row
              to="/"
              search={{ query: [ownTraces, wordTerm(name)].filter(Boolean).join(" "), ...window }}
              title={`Find traces with ${name}`}
              className="block truncate outline-none after:absolute after:inset-0 focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-focus"
            >
              {name}
            </Link>
          )}
        />
      )}
    </section>
  );
}

export function ServiceDetailsSkeleton() {
  return (
    <div inert className="@container h-full overflow-hidden">
      <div className="appear-late h-16 px-3.5 pt-3.5">
        <SkeletonBox width={140} height={11} />
      </div>
      <CallTable
        firstColumn="Operation"
        serviceOf={({ name }) => name}
        sort="calls"
        onSortChange={noop}
        renderName={noop}
      />
    </div>
  );
}
