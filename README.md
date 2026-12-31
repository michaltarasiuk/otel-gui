# otel-gui

See what your app does while you build it. otel-gui receives OpenTelemetry traces, logs and metrics on your computer and shows what was slow, what failed and why. The data stays in one SQLite file on your disk.

<picture><source media="(prefers-color-scheme: dark)" srcset="docs/trace-dark.webp"><img alt="A checkout trace: a waterfall of spans from five services, with a failed payment call selected and its error, stack trace and attributes beside it" src="docs/trace.webp"></picture>

## Quick start

You need Node 26 and pnpm.

```sh
pnpm install
pnpm start
```

Open http://localhost:4318. To fill it with example data, run this in a second terminal:

```sh
pnpm seed
```

## Send data from your app

Most OpenTelemetry SDKs need only this:

```sh
OTEL_SERVICE_NAME=my-service
OTEL_EXPORTER_OTLP_ENDPOINT=http://127.0.0.1:4318
```

The Setup page has code to copy for Node, Python, Go, Java and the browser. To open it, click **Receiving on** at the top of any list.

<picture><source media="(prefers-color-scheme: dark)" srcset="docs/setup-dark.webp"><img alt="The Setup page with the commands to install and run OpenTelemetry in a Node app" src="docs/setup.webp"></picture>

| Protocol       | Address                 |
| -------------- | ----------------------- |
| OTLP over HTTP | `http://127.0.0.1:4318` |
| OTLP over gRPC | `http://127.0.0.1:4317` |

To keep two apps apart, give each one a project. You can switch projects at the top of the page.

```sh
OTEL_EXPORTER_OTLP_HEADERS=x-otel-gui-project=shop
```

## Find the trace

<picture><source media="(prefers-color-scheme: dark)" srcset="docs/traces-dark.webp"><img alt="The list of traces under a chart of how many started over half an hour, with the failed ones in red" src="docs/traces.webp"></picture>

- New traces appear on their own. **Pause** stops the list while you read.
- Search by name, service or attribute, such as `http.response.status_code=500`.
- Pin a trace with a note, and **Clear** won't delete it.
- <kbd>⌘ K</kbd> or <kbd>Ctrl K</kbd> searches traces, logs, metrics and pages at once.

The **Duration** chart has a dot for each trace. Click one to open it, or drag around the slow ones to see what they have in common.

<picture><source media="(prefers-color-scheme: dark)" srcset="docs/durations-dark.webp"><img alt="A dot for each trace by start time and duration, with the failed ones in red, above the list of traces" src="docs/durations.webp"></picture>

## Find the cause

- **Critical path** fades every span that didn't affect how long the trace took.
- **Hints** point out repeated queries, calls that could run in parallel and time that no span covers.
- Identical calls share one row, such as `SELECT products ×24`.
- The details of a span show its error, stack trace, logs, attributes and how long the same operation usually takes. A line of the stack trace opens in your editor.
- Save a trace as an HTML file that anyone can open, or as JSON to import later.

### Flame graph

The same trace, with each span under the one that called it.

<picture><source media="(prefers-color-scheme: dark)" srcset="docs/flame-graph-dark.webp"><img alt="The checkout trace as a flame graph, with the failed payment call selected" src="docs/flame-graph.webp"></picture>

### Operations

The same trace as a table, with the operations that took the most time of their own first.

<picture><source media="(prefers-color-scheme: dark)" srcset="docs/operations-dark.webp"><img alt="A table of the operations in the checkout trace with their calls, total, average and self time" src="docs/operations.webp"></picture>

### AI calls

Calls to AI models with their messages, tokens and cost.

<picture><source media="(prefers-color-scheme: dark)" srcset="docs/ai-calls-dark.webp"><img alt="The calls of an AI agent with their tokens and cost, and the messages of the selected call beside them" src="docs/ai-calls.webp"></picture>

### Compare

Two traces side by side, with a list of what got slower.

<picture><source media="(prefers-color-scheme: dark)" srcset="docs/compare-dark.webp"><img alt="Two checkout traces compared: the second took 308 ms longer, and the payment call and product queries added the most" src="docs/compare.webp"></picture>

## See the whole app

### Logs

Live logs with a link to their trace.

<picture><source media="(prefers-color-scheme: dark)" srcset="docs/logs-dark.webp"><img alt="Live logs under a chart of errors, warnings and other logs over half an hour" src="docs/logs.webp"></picture>

**Group similar** puts repeated messages in one row.

<picture><source media="(prefers-color-scheme: dark)" srcset="docs/similar-logs-dark.webp"><img alt="Log messages grouped by pattern, with how often each one was written over time" src="docs/similar-logs.webp"></picture>

### Metrics

Charts of counters, gauges and histograms, with a link to the traces behind a point.

<picture><source media="(prefers-color-scheme: dark)" srcset="docs/metrics-dark.webp"><img alt="The p50, p95 and p99 of request duration over half an hour, with a marker for each linked trace" src="docs/metrics.webp"></picture>

### Errors

The same error in one row, with its traces. You get a notice when a new one appears.

<picture><source media="(prefers-color-scheme: dark)" srcset="docs/errors-dark.webp"><img alt="Errors grouped by type and message, with the stack trace of the selected one and every time it happened" src="docs/errors.webp"></picture>

### Queries

Database queries of all traces, with the slowest and the most repeated.

<picture><source media="(prefers-color-scheme: dark)" srcset="docs/queries-dark.webp"><img alt="Database queries sorted by total time, with how often each one ran and the most in a single trace" src="docs/queries.webp"></picture>

### Services

Traffic, failures and p95 of each service, and a comparison of two versions.

<picture><source media="(prefers-color-scheme: dark)" srcset="docs/services-dark.webp"><img alt="Five services with their calls, failures, median and p95, and the operations of the selected one" src="docs/services.webp"></picture>

**Map** shows which service calls which.

<picture><source media="(prefers-color-scheme: dark)" srcset="docs/service-map-dark.webp"><img alt="A map of services and databases with the number of calls between them, the failing ones in red" src="docs/service-map.webp"></picture>

## Let a coding agent read it

otel-gui has an MCP server, so an agent can look for the slow query itself. It can only read. For Claude Code:

```sh
claude mcp add --transport http otel-gui http://127.0.0.1:4318/mcp
```

Passwords, tokens and emails are replaced with `[hidden]` in what the agent reads, and in everything you copy or save from the app. It recognises common formats and names, so look through a file before you send it to someone.

## Check limits in tests

Write down how much an operation may take:

```json
{
  "limits": [{ "operation": "GET /checkout", "maxDuration": 500, "maxQueries": 20, "maxErrors": 0 }]
}
```

Run your tests with otel-gui on, then:

```sh
pnpm check-limits limits.json
```

`maxDuration` is in milliseconds. The command fails when any call went over a limit, or when the operation never ran, and prints a link to the worst trace.

## Settings

Set these as environment variables.

| Name                | Default                     | What it does                                                    |
| ------------------- | --------------------------- | --------------------------------------------------------------- |
| `PORT`              | `4318`                      | Port of the app and of OTLP over HTTP                           |
| `GRPC_PORT`         | `4317`                      | Port of OTLP over gRPC                                          |
| `DATABASE_PATH`     | `apps/api/data/otel-gui.db` | Where the data is stored                                        |
| `MAX_SPANS`         | `500000`                    | Spans kept in each project. The oldest traces are deleted first |
| `MAX_LOGS`          | `500000`                    | Logs kept in each project                                       |
| `MAX_METRIC_POINTS` | `500000`                    | Metric points kept in each project                              |
| `ALLOWED_ORIGINS`   | none                        | Sites other than localhost that may send data from a browser    |

The app answers only on your own computer. It has no login, so don't put it on a public server.

## Development

- `apps/web`: React, Vite, TanStack Router and Query, Tailwind
- `apps/api`: Hono and SQLite, run by Node without a build step
- `apps/e2e`: tests in a browser, written with [e2e](https://github.com/e2e-inc/e2e)

| Command          | What it does                                                                 |
| ---------------- | ---------------------------------------------------------------------------- |
| `pnpm dev`       | Runs the web app on http://localhost:5173 and the API on port 4318           |
| `pnpm test`      | Runs the unit and API tests                                                  |
| `pnpm e2e`       | Builds the app and tests it in Chromium. The first run downloads the browser |
| `pnpm typecheck` | Checks the types                                                             |
| `pnpm lint`      | Runs the linter                                                              |
| `pnpm format`    | Formats the code                                                             |

A Git hook lints and formats what you commit. Another one checks types and runs the tests before a push.

`apps/api/src/gen` is generated from the OpenTelemetry `.proto` files. To update it, change the version in `apps/api/buf.gen.yaml` and run `pnpm --filter @otel-gui/api generate`.
