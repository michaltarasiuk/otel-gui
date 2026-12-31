# otel-gui

A web app for debugging with OpenTelemetry traces. Open a trace and quickly see what was slow, what failed and why.

## Layout

- `apps/web`: Vite, React, TanStack Router and Query, Tailwind
- `apps/api`: Hono, run directly by Node (no build step)

The web app calls the API through Hono's typed client, using types from `@otel-gui/api`.

## Commands

Requires Node 26 and pnpm.

- `pnpm install`
- `pnpm dev`: web on http://localhost:5173, API on http://127.0.0.1:4318
- `pnpm typecheck`, `pnpm test`, `pnpm lint`, `pnpm format`
- `pnpm build`: builds the web app

Git hooks (Lefthook) are installed by `pnpm install`. Committing lints and formats staged files; pushing runs the typecheck and tests.

## Sending traces

The API accepts OTLP/HTTP traces at `POST http://127.0.0.1:4318/v1/traces`, as protobuf or JSON, optionally gzipped. gRPC is not supported, so set `OTEL_EXPORTER_OTLP_PROTOCOL=http/protobuf` if your SDK uses it by default.

Spans are stored in SQLite at `apps/api/data/otel-gui.db`. Set `DATABASE_PATH` to use another file.

To add realistic example traces, run `pnpm seed` while `pnpm dev` is running. Each run adds 24 traces, including a slow checkout with a failed payment and repeated queries.

To send simpler ones, install [telemetrygen](https://github.com/open-telemetry/opentelemetry-collector-contrib/tree/main/cmd/telemetrygen) and run it while `pnpm dev` is running:

```sh
telemetrygen traces --otlp-http --otlp-insecure --otlp-endpoint 127.0.0.1:4318 --traces 3 --child-spans 4
```

Add `--status-code Error` to send failed spans.

## OTLP schema

`apps/api/src/gen` is generated from the official OpenTelemetry `.proto` files. To update it, change the version in `apps/api/buf.gen.yaml` and run `pnpm --filter @otel-gui/api generate`.
