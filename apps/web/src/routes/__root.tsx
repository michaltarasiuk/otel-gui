import { noop } from "@tanstack/react-query";
import { createRootRoute, Outlet } from "@tanstack/react-router";
import { NewErrors } from "../components/new-errors.tsx";
import { loadServices } from "../lib/services.ts";

export const Route = createRootRoute({
  loader: () => loadServices().catch(noop),
  staleTime: Infinity,
  component: Root,
});

function Root() {
  return (
    <>
      <Outlet />
      <NewErrors />
    </>
  );
}
