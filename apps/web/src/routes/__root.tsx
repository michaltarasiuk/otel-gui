import { createRootRoute, Link, Outlet } from "@tanstack/react-router";
import { NewErrors } from "#/components/new-errors.tsx";
import { Message, Page } from "#/components/page.tsx";

export const Route = createRootRoute({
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
