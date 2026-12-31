import { noop } from "@tanstack/react-query";
import { createRootRoute, Link, Outlet } from "@tanstack/react-router";
import { NewErrors } from "../components/new-errors.tsx";
import { Message, Page } from "../components/page.tsx";
import { loadServices } from "../lib/services.ts";

export const Route = createRootRoute({
  loader: () => loadServices().catch(noop),
  staleTime: Infinity,
  component: Root,
  notFoundComponent: NotFound,
});

function Root() {
  return (
    <>
      <Outlet />
      <NewErrors />
    </>
  );
}

function NotFound() {
  return (
    <Page path={null} status={null}>
      <main className="min-h-0 flex-1 overflow-auto">
        <Message title="Page not found">
          <Link to="/" className="underline">
            Go to traces
          </Link>
        </Message>
      </main>
    </Page>
  );
}
