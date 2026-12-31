# otel-gui

A local web app for debugging with OpenTelemetry traces. Open a trace and quickly see what was slow, what failed and why.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/trace-details-dark.png">
  <img alt="A checkout trace in otel-gui: a waterfall of spans from five services, with a failed payment call selected and its error, stack trace and attributes beside it" src="docs/trace-details.png" width="800">
</picture>

## What it shows

- **Critical path**: fades every span that didn't affect how long the trace took, and shows each service's share of the time.
- **Errors**: marks failed spans in the waterfall, with the message and stack trace in the details panel.
- **Repeated calls**: groups identical calls under one row, such as `SELECT products ×24`, so N+1 queries stand out.
- **Slowest spans**: filters to the 10% of spans with the most self time.
- **Search**: finds spans by name, service, ID, status message or attribute.
- **Zoom**: drag across the overview, or hold Ctrl or ⌘ and scroll over the waterfall.
- **Keyboard**: arrow keys move through spans, `/` searches and `?` lists every shortcut.
- **Finding a trace**: search the list by name, service or trace ID, and keep only traces with errors or longer than a given time.
- **Live list**: new traces appear within about a second and are briefly highlighted.
- **Light and dark**: follows your system setting.

## Quick start

Requires Node 26 and pnpm.

```sh
pnpm install
pnpm dev
```

Open http://localhost:5173. To fill it with realistic example traces, run this in a second terminal:

```sh
pnpm seed
```

Each run adds 24 traces, including the checkout in the screenshot.

## Sending your own traces

The API accepts OTLP/HTTP traces at `POST http://127.0.0.1:4318/v1/traces`, as protobuf or JSON, optionally gzipped. gRPC is not supported, so set `OTEL_EXPORTER_OTLP_PROTOCOL=http/protobuf` if your SDK uses it by default.

Spans are stored in SQLite at `apps/api/data/otel-gui.db`. Set `DATABASE_PATH` to use another file.

When there are more than 500,000 spans (about 500 MB), the traces that arrived first are deleted. Set `MAX_SPANS` to change the limit. **Clear** on the trace list deletes everything.

To send simple traces from the command line, install [telemetrygen](https://github.com/open-telemetry/opentelemetry-collector-contrib/tree/main/cmd/telemetrygen) and run it while `pnpm dev` is running:

```sh
telemetrygen traces --otlp-http --otlp-insecure --otlp-endpoint 127.0.0.1:4318 --traces 3 --child-spans 4
```

Add `--status-code Error` to send failed spans.

## Development

- `apps/web`: Vite, React, TanStack Router and Query, Tailwind
- `apps/api`: Hono, run directly by Node (no build step)

The web app calls the API through Hono's typed client, using types from `@otel-gui/api`.

| Command          | What it does                                                                   |
| ---------------- | ------------------------------------------------------------------------------ |
| `pnpm dev`       | Runs the web app on http://localhost:5173 and the API on http://127.0.0.1:4318 |
| `pnpm test`      | Runs the tests                                                                 |
| `pnpm typecheck` | Checks the types                                                               |
| `pnpm lint`      | Runs the linter                                                                |
| `pnpm format`    | Formats the code                                                               |
| `pnpm build`     | Builds the web app                                                             |

Git hooks (Lefthook) are installed by `pnpm install`. Committing lints and formats staged files; pushing runs the typecheck and tests.

### OTLP schema

`apps/api/src/gen` is generated from the official OpenTelemetry `.proto` files. To update it, change the version in `apps/api/buf.gen.yaml` and run `pnpm --filter @otel-gui/api generate`.
