# Features

`[x]` is done, `[ ]` is planned.

## Receiving data

- [x] OTLP/HTTP traces as protobuf or JSON, optionally gzipped
- [x] Clear errors for invalid spans, while valid ones in the same request are kept
- [x] Exporter retries don't create duplicates
- [x] Storage in one local SQLite file
- [x] Clear all data, and delete the oldest automatically above a limit
- [x] `pnpm seed` for realistic example traces
- [x] OTLP logs
- [x] OTLP metrics

## Trace list

- [x] Live updates, with new traces highlighted
- [x] Search by name, service or trace ID
- [x] Filters: with errors, longer than a given time
- [x] Filters stay in the address and when moving between traces
- [x] Live histogram: traces over time with errors in red, drag to pick a time range
- [x] Scatter plot of durations, click a dot to open its trace
- [x] What slow traces have in common
- [x] Sort by start, duration, spans or errors
- [x] Search by attribute, such as `http.response.status_code=500`
- [x] Click an attribute value to filter by it
- [x] Pause live updates, with a count of new traces
- [x] Saved views

## Trace details

- [x] Waterfall with services in different colours
- [x] Overview of the whole trace, drag to zoom
- [x] Critical path filter and each service's share of the time
- [x] Error, slowest 10% and text filters, next and previous match, hide others
- [x] Repeated calls grouped under one row (`×24`)
- [x] Span panel: error with stack trace, attributes, events, links, resource, JSON
- [x] Newer and older trace
- [x] `f` zooms to the selected span
- [x] Service colours that stay the same on every page and after a reload
- [x] Operation summary: how many times each operation ran and how long it took in total
- [x] Hints: repeated queries, calls that could run in parallel, time that no span covers
- [x] Slower than usual: compare a span with how long the same operation usually takes
- [x] Flame graph
- [x] Compare two traces
- [x] Export a trace to a file and import it back
- [x] Copy an HTTP span as cURL
- [x] Open a stack trace line in the editor
- [x] AI calls: prompt, response, tokens and cost

## Logs

- [x] Logs page: live, search, filters by level and service, histogram
- [x] Logs of a span in the trace details, and a log's trace

## Metrics

- [x] Metrics page: charts, time range, p50, p95 and p99
- [x] Open the trace behind a point on a chart

## Overview

- [x] Errors page: the same error in one row, with a count and its traces
- [x] Services page: traffic, error rate and p95
- [x] Small charts in tables
- [x] Service map

## Whole app

- [x] Keyboard shortcuts and a window that lists them
- [x] Light and dark theme that follow the system
- [x] Command palette on Ctrl or ⌘ and K
- [x] Stay fast with a trace of 10,000 spans and a full database
- [x] Run everything with one command on one port
- [x] OTLP over gRPC on port 4317
- [x] MCP server, so a coding agent can read traces, logs and metrics
- [x] Setup guide with code to copy for Node, Python, Go and Java
- [x] Compare an operation before and after a change, by service version
- [x] Notification about an error that never happened before
- [x] Data straight from the browser (CORS)
- [x] Separate projects, so apps don't mix
- [x] A trace as one HTML file that opens anywhere
- [x] Limits for tests: how many queries and how much time an operation may take
- [x] Database queries of all traces: slowest, most frequent, repeated
- [x] Pin a trace with a note, so cleaning up keeps it
- [x] Hint about broken traces, when a service doesn't pass the context on
- [x] Similar logs in one row
- [x] Search traces and logs at once from the command menu
- [x] Hide passwords, tokens and emails in everything that leaves the app
- [ ] End-to-end tests of the most important flows
- [ ] README and screenshots for everything above

## Maybe later

- Install with one command (`npx` or Docker)
- Send a request again and compare both traces
- Link from a trace to the line of code on GitHub
- Own dashboard with pinned charts
- Cost of AI calls over time
- Import from Jaeger and Zipkin
- Search with a plain sentence
