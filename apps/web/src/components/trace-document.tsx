import type { ReactNode } from "react";
import { errorLabel, formatAttribute } from "../lib/attributes.ts";
import type { Attribute } from "../lib/attributes.ts";
import { cn } from "../lib/cn.ts";
import { formatDuration, nanosToMillis } from "../lib/format.ts";
import type { Log } from "../lib/queries.ts";
import { rowsInOrder } from "../lib/search.ts";
import type { SpanNode, SpanTree } from "../lib/span-tree.ts";
import { Icon } from "./icon.tsx";
import { LogLevel } from "./log-level.tsx";
import { ServiceName } from "./service-name.tsx";
import { serviceClass } from "../lib/services.ts";

interface TraceDocumentProps {
  name: string;
  tree: SpanTree;
  logs: Log[];
}

export function TraceDocument({ name, tree, logs }: TraceDocumentProps) {
  const spans = rowsInOrder(tree.roots).filter((node) => !node.isGroup);
  const first = spans.reduce((a, b) => (a.start < b.start ? a : b)).span;
  const startedAt = new Date(nanosToMillis(first.startTimeUnixNano)).toISOString();
  const errorCount = spans.filter(({ span }) => errorLabel(span) !== null).length;

  return (
    <body className="bg-paper text-ui text-ink">
      <header className="flex flex-wrap items-baseline gap-x-4 gap-y-1 border-b border-line bg-chrome px-3.5 py-2.5 text-muted">
        <h1 className="text-sm font-semibold wrap-anywhere text-ink">{name}</h1>
        <span>{formatDuration(tree.duration)}</span>
        <span>
          {spans.length} {spans.length === 1 ? "span" : "spans"}
        </span>
        {errorCount > 0 && (
          <span className="text-error-ink">
            {errorCount} {errorCount === 1 ? "error" : "errors"}
          </span>
        )}
        <time dateTime={startedAt}>{startedAt.replace("T", " ").replace("Z", " UTC")}</time>
        <span className="font-mono text-small wrap-anywhere">{first.traceId}</span>
      </header>
      <main>
        {spans.map((node) => (
          <SpanEntry key={node.value} node={node} total={tree.duration} />
        ))}
        {logs.length > 0 && (
          <section>
            <h2 className="border-b border-line px-3.5 pt-6 pb-1.5 text-sm font-semibold">Logs</h2>
            {logs.map((log) => (
              <LogEntry key={log.id} log={log} startedAt={BigInt(first.startTimeUnixNano)} />
            ))}
          </section>
        )}
      </main>
    </body>
  );
}

function SpanEntry({ node, total }: { node: SpanNode; total: number }) {
  const { span, label, start, duration } = node;
  const error = errorLabel(span);
  const share = (time: number) => `${total === 0 ? 0 : (time / total) * 100}%`;
  return (
    <details className="border-b border-grid open:bg-chrome">
      <summary className="flex h-7.75 cursor-default items-center gap-3 px-3.5 hover:bg-hover">
        <span
          className="flex w-2/5 min-w-0 shrink-0 items-center gap-1.5"
          style={{ paddingInlineStart: `${levelOf(node) * 14}px` }}
        >
          <span className="truncate" title={label}>
            {label}
          </span>
          {error !== null && (
            <span className="flex shrink-0 items-center gap-1 text-error-ink">
              <Icon name="error" size={14} />
              {error}
            </span>
          )}
        </span>
        <span className="flex w-28 shrink-0">
          <ServiceName service={span.service} />
        </span>
        <span className="w-18 shrink-0 text-end tabular-nums">{formatDuration(duration)}</span>
        <span className="relative h-3.5 min-w-20 flex-1">
          <span
            className={cn(
              "absolute inset-y-0 min-w-0.5 rounded-sm border border-(--service) bg-(--service-soft)",
              error === null ? serviceClass(span.service) : "service-error",
            )}
            style={{ insetInlineStart: share(start), width: share(duration) }}
          />
        </span>
      </summary>
      <div className="px-3.5 pt-1 pb-3">
        {span.statusMessage && <p className="pb-1 text-error-ink">{span.statusMessage}</p>}
        <AttributeTable title="Attributes" attributes={span.attributes} />
        {span.events.map((event, index) => (
          <AttributeTable
            key={index}
            title={`Event ${event.name ?? ""}`}
            attributes={event.attributes ?? []}
          />
        ))}
        <AttributeTable title="Resource" attributes={span.resourceAttributes} />
      </div>
    </details>
  );
}

function levelOf(node: SpanNode): number {
  let level = 0;
  for (let { parent } = node; parent; { parent } = parent) level += parent.isGroup ? 0 : 1;
  return level;
}

function AttributeTable({ title, attributes }: { title: string; attributes: Attribute[] }) {
  return (
    attributes.length > 0 && (
      <>
        <h3 className="pt-2 pb-0.5 text-small text-muted">{title}</h3>
        <dl>
          {attributes.map(({ key, value }) => (
            <Pair key={key} name={key}>
              {formatAttribute(value)}
            </Pair>
          ))}
        </dl>
      </>
    )
  );
}

function Pair({ name, children }: { name?: string; children: ReactNode }) {
  return (
    <div className="flex gap-3 py-0.5">
      <dt className="w-56 shrink-0 wrap-anywhere text-muted">{name}</dt>
      <dd className="min-w-0 flex-1 font-mono text-small leading-4.75 wrap-anywhere whitespace-pre-wrap">
        {children}
      </dd>
    </div>
  );
}

function LogEntry({ log, startedAt }: { log: Log; startedAt: bigint }) {
  const { timeUnixNano, severity, service, body, eventName } = log;
  const time = nanosToMillis(BigInt(timeUnixNano) - startedAt);
  return (
    <div className="flex items-baseline gap-3 border-b border-grid px-3.5 py-1.5">
      <span className="w-18 shrink-0 text-end text-muted tabular-nums">
        {time < 0 ? "−" : ""}
        {formatDuration(Math.abs(time))}
      </span>
      <span className="w-20 shrink-0">
        <LogLevel severity={severity} />
      </span>
      <span className="flex w-28 shrink-0">
        <ServiceName service={service} />
      </span>
      <span className="min-w-0 font-mono text-small wrap-anywhere whitespace-pre-wrap">
        {body || eventName}
      </span>
    </div>
  );
}
