# otel-gui

A small web app for viewing OpenTelemetry traces.

## Layout

- `apps/web`: Vite, React, TanStack Router and Query, Tailwind
- `apps/api`: Hono, run directly by Node (no build step)

The web app calls the API through Hono's typed client, using types from `@otel-gui/api`.

## Commands

Requires Node 24+ and pnpm.

- `pnpm install`
- `pnpm dev`: web on http://localhost:5173, API on http://127.0.0.1:4318
- `pnpm typecheck`, `pnpm test`, `pnpm lint`, `pnpm format`
- `pnpm build`: builds the web app

Git hooks (Lefthook) are installed by `pnpm install`. Committing lints and formats staged files; pushing runs the typecheck and tests.
