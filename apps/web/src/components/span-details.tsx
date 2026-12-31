import { Tabs, TabsList, TabsPanel, TabsTab } from "@ui-sdk/react/tabs";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { errorLabel, findAttribute, formatAttribute, isException } from "../lib/attributes.ts";
import type { Attribute, SpanEvent } from "../lib/attributes.ts";
import { formatDuration, nanosToMillis } from "../lib/format.ts";
import type { Span } from "../lib/queries.ts";
import type { SpanNode } from "../lib/span-tree.ts";
import { CopyButton, IconButton } from "./icon-button.tsx";
import { Icon } from "./icon.tsx";
import { ServiceName } from "./service-name.tsx";

const SPAN_KINDS = ["Unspecified", "Internal", "Server", "Client", "Producer", "Consumer"];
const STATUSES = ["Unset", "OK", "Error"];

interface SpanDetailsProps {
  node: SpanNode;
  onClose: () => void;
}

export function SpanDetails({ node, onClose }: SpanDetailsProps) {
  const { span, start, duration } = node;
  const { attributes, events, links, resourceAttributes } = span;
  const scope = [span.scopeName, span.scopeVersion].filter(Boolean).join(" ");
  const json = JSON.stringify(span, null, 2);

  return (
    <section aria-label="Span details" className="flex h-full flex-col">
      <header className="shrink-0 border-b border-line px-3 pt-2 pb-2.5">
        <div className="flex items-center gap-2">
          <h2 className="min-w-0 text-sm font-semibold break-words">{span.name}</h2>
          <span className="-mr-1.5 ml-auto">
            <IconButton icon="close" label="Close details" onClick={onClose} />
          </span>
        </div>
        <div className="flex items-center gap-3 text-muted">
          <ServiceName service={span.service} />
          <span className="flex items-center font-mono text-small">
            {span.spanId}
            <CopyButton text={span.spanId} label="Copy span ID" />
          </span>
        </div>
        <dl className="mt-1.5 grid grid-cols-[repeat(auto-fill,minmax(104px,1fr))] gap-x-3 gap-y-1.5 tabular-nums">
          <Fact label="Status">
            {errorLabel(span) ? (
              <span className="flex items-center gap-1 text-error-ink">
                <Icon name="error" size={14} />
                Error
              </span>
            ) : (
              STATUSES[span.statusCode]
            )}
          </Fact>
          <Fact label="Duration">{formatDuration(duration)}</Fact>
          <Fact label="Self time">{formatDuration(node.selfTime)}</Fact>
          <Fact label="Starts at">{formatDuration(start)}</Fact>
          <Fact label="Kind">{SPAN_KINDS[span.kind]}</Fact>
          {scope && (
            <div className="col-span-full">
              <Fact label="Instrumentation">{scope}</Fact>
            </div>
          )}
        </dl>
      </header>
      <div className="min-h-0 flex-1 overflow-auto">
        <Failure span={span} />
        <Tabs defaultValue="attributes">
          <TabsList
            aria-label="Span data"
            className="sticky top-0 z-10 flex gap-2 overflow-x-auto border-b border-line bg-white px-2"
          >
            <TabsTab value="attributes" className="tab">
              Attributes <Count of={attributes} />
            </TabsTab>
            <TabsTab value="events" className="tab">
              Events <Count of={events} />
            </TabsTab>
            <TabsTab value="links" className="tab">
              Links <Count of={links} />
            </TabsTab>
            <TabsTab value="resource" className="tab">
              Resource <Count of={resourceAttributes} />
            </TabsTab>
            <TabsTab value="json" className="tab">
              JSON
            </TabsTab>
          </TabsList>
          <TabsPanel value="attributes">
            <AttributeList attributes={attributes} empty="This span has no attributes." />
          </TabsPanel>
          <TabsPanel value="events">
            {events.length === 0 && <Empty>This span has no events.</Empty>}
            {events.map((event, index) => (
              <Event key={index} event={event} span={span} />
            ))}
          </TabsPanel>
          <TabsPanel value="links">
            {links.length === 0 && <Empty>This span has no links.</Empty>}
            {links.map((link, index) => (
              <div key={index} className="border-b border-grid">
                <h3 className="px-3 pt-2 font-mono text-small break-all">
                  <Link
                    to="/traces/$traceId"
                    params={{ traceId: link.traceId ?? "" }}
                    search={{ span: link.spanId }}
                    className="text-focus hover:underline"
                  >
                    {link.traceId} / {link.spanId}
                  </Link>
                </h3>
                <AttributeList attributes={link.attributes ?? []} />
              </div>
            ))}
          </TabsPanel>
          <TabsPanel value="resource">
            <AttributeList attributes={resourceAttributes} empty="No resource attributes." />
          </TabsPanel>
          <TabsPanel value="json" className="relative">
            <span className="absolute top-1 right-1.5">
              <CopyButton text={json} label="Copy JSON" />
            </span>
            <pre className="overflow-x-auto p-3 font-mono text-small">{json}</pre>
          </TabsPanel>
        </Tabs>
      </div>
    </section>
  );
}

export function GroupDetails({ node, onClose }: SpanDetailsProps) {
  const { span, label, start, children = [] } = node;
  const durations = children.map(({ duration }) => duration);
  const total = durations.reduce((sum, duration) => sum + duration, 0);

  return (
    <section aria-label="Span details" className="h-full overflow-auto px-3 pt-2 pb-2.5">
      <div className="flex items-center gap-2">
        <h2 className="min-w-0 text-sm font-semibold break-words">
          {label} <span className="font-normal text-muted">×{children.length}</span>
        </h2>
        <span className="-mr-1.5 ml-auto">
          <IconButton icon="close" label="Close details" onClick={onClose} />
        </span>
      </div>
      <ServiceName service={span.service} />
      <dl className="mt-2.5 grid grid-cols-[repeat(auto-fill,minmax(104px,1fr))] gap-x-3 gap-y-1.5 tabular-nums">
        <Fact label="Added up">{formatDuration(total)}</Fact>
        <Fact label="Average">{formatDuration(total / children.length)}</Fact>
        <Fact label="Starts at">{formatDuration(start)}</Fact>
        <Fact label="Shortest">{formatDuration(Math.min(...durations))}</Fact>
        <Fact label="Longest">{formatDuration(Math.max(...durations))}</Fact>
      </dl>
      <p className="mt-3 text-muted">
        The same call was made {children.length} times under one parent. If these are database
        queries, a single query might do. Expand the row to see each call.
      </p>
    </section>
  );
}

function Failure({ span }: { span: Span }) {
  const exception = span.events.find(isException)?.attributes;
  const title = findAttribute(exception, "exception.type") || errorLabel(span);
  const message = findAttribute(exception, "exception.message") || span.statusMessage;
  const stack = findAttribute(exception, "exception.stacktrace");
  if (!title) return null;

  return (
    <div className="m-3 rounded-sm border border-[#f3cdd8] bg-[#fdf0f3]">
      <div className="flex items-start gap-2 py-1 ps-2.5 pe-1">
        <div className="min-w-0 py-1">
          <h3 className="font-semibold text-error-ink">{title}</h3>
          <p className="break-words">{message}</p>
        </div>
        <span className="ml-auto">
          <CopyButton
            text={stack || [title, message].filter(Boolean).join(": ")}
            label="Copy error"
          />
        </span>
      </div>
      {stack && (
        <pre className="max-h-48 overflow-auto border-t border-[#f3cdd8] px-2.5 py-2 font-mono text-[11.5px] leading-[17px]">
          {stack}
        </pre>
      )}
    </div>
  );
}

function Event({ event, span }: { event: SpanEvent; span: Span }) {
  const offset = BigInt(event.timeUnixNano ?? 0) - BigInt(span.startTimeUnixNano);
  return (
    <div className="border-b border-grid">
      <h3 className="flex gap-3 px-3 pt-2 font-medium">
        {event.name}
        <span
          className="ml-auto font-normal text-muted tabular-nums"
          title="After the start of the span"
        >
          +{formatDuration(nanosToMillis(offset))}
        </span>
      </h3>
      <AttributeList attributes={event.attributes ?? []} />
    </div>
  );
}

function AttributeList({ attributes, empty }: { attributes: Attribute[]; empty?: string }) {
  if (attributes.length === 0) return empty ? <Empty>{empty}</Empty> : <div className="h-2" />;
  return (
    <dl className="py-1 font-mono text-small">
      {attributes.map(({ key = "", value }) => (
        <div
          key={key}
          className="group relative grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-3 px-3 py-1 hover:bg-hover"
        >
          <dt className="break-words text-muted">{key}</dt>
          <dd className="break-words whitespace-pre-wrap">{formatAttribute(value)}</dd>
          <span className="absolute top-0 right-1 bg-hover opacity-0 group-hover:opacity-100 focus-within:opacity-100">
            <CopyButton text={formatAttribute(value)} label={`Copy ${key}`} />
          </span>
        </div>
      ))}
    </dl>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-small text-muted">{label}</dt>
      <dd className="break-words">{children}</dd>
    </div>
  );
}

function Count({ of: items }: { of: unknown[] }) {
  return items.length > 0 && <span className="text-small text-muted">{items.length}</span>;
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="p-3 text-muted">{children}</p>;
}
