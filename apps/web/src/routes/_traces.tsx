import { hashKey } from "@tanstack/react-query";
import { createFileRoute, Outlet, retainSearchParams, useMatch } from "@tanstack/react-router";
import { Activity, useState } from "react";
import { TracesPage } from "../components/traces-page.tsx";
import { parseTraceFilters } from "../lib/trace-filters.ts";

export const Route = createFileRoute("/_traces")({
  validateSearch: parseTraceFilters,
  search: {
    middlewares: [
      retainSearchParams(["query", "errors", "longerThan", "sort", "chart", "last", "from", "to"]),
    ],
  },
  component: TracesLayout,
});

function TracesLayout() {
  const filters = hashKey([Route.useSearch()]);
  const isListShown = useMatch({ from: "/_traces/", shouldThrow: false }) !== undefined;
  const [list, setList] = useState({ isShown: isListShown, filters, visit: 0 });

  if (list.isShown !== isListShown) {
    const hasNewFilters = isListShown && list.filters !== filters;
    setList({
      isShown: isListShown,
      filters,
      visit: hasNewFilters ? list.visit + 1 : list.visit,
    });
  }

  return (
    <>
      <Activity mode={isListShown ? "visible" : "hidden"}>
        <TracesPage key={list.visit} />
      </Activity>
      <Outlet />
    </>
  );
}
