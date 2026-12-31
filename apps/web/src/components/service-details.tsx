import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { attributeTerm, wordTerm } from "../lib/attributes.ts";
import type { CallSort, ServiceFilters } from "../lib/overview-filters.ts";
import { callsQuery } from "../lib/queries.ts";
import { CallTable } from "./call-table.tsx";
import { DetailsHeader } from "./details.tsx";

interface ServiceDetailsProps {
  service: string;
  filters: ServiceFilters;
  onClose: () => void;
}

export function ServiceDetails({ service, filters, onClose }: ServiceDetailsProps) {
  const { last, from, to } = filters;
  const window = { last, from, to };
  const [sort, setSort] = useState<CallSort>("calls");
  const { data: rows } = useQuery(callsQuery(filters, service));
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
      </nav>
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
    </section>
  );
}
