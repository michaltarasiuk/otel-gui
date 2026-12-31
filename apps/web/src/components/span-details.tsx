import { Tabs, TabsList, TabsPanel, TabsTab } from "@ui-sdk/react/tabs";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import type { ReactNode } from "react";
import { errorLabel, findAttribute, formatAttribute, isException } from "../lib/attributes.ts";
import type { Attribute, SpanEvent } from "../lib/attributes.ts";
import { formatDuration, nanosToMillis } from "../lib/format.ts";
import type { Span } from "../lib/queries.ts";
import type { SpanNode } from "../lib/span-tree.ts";
import { CopyButton, IconButton } from "./icon-button.tsx";
import { ServiceName } from "./service-name.tsx";

const SPAN_KINDS = ["", "internal", "server", "client", "producer", "consumer"];
const FRAMES_SHOWN = 3;

interface SpanDetailsProps {
  node: SpanNode;
  onClose: () => void;
}

export function SpanDetails({ node, onClose }: SpanDetailsProps) {
  const { span, start, duration, selfTime } = node;
  const { attributes, events, links, resourceAttributes } = span;
  const json = JSON.stringify(span, null, 2);

  return (
    <section aria-label="Span details" className="h-full overflow-auto">
      <Header
        title={span.name}
        service={span.service}
        kind={SPAN_KINDS[span.kind]}
        actions={<CopyButton text={json} label="Copy span" />}
        onClose={onClose}
      />
      <Facts
        facts={[
          ["Start", formatDuration(start)],
          ["Duration", formatDuration(duration)],
          ["Self", formatDuration(selfTime)],
        ]}
      />
      <Failure span={span} />
      <Tabs defaultValue="attributes">
        <TabsList
          aria-label="Span data"
          className="sticky top-0 z-10 mb-1.5 flex gap-4.5 overflow-x-auto border-b border-line bg-white px-3.5"
        >
          <Tab value="attributes" count={attributes.length}>
            Attributes
          </Tab>
          <Tab value="events" count={events.length}>
            Events
          </Tab>
          <Tab value="links" count={links.length}>
            Links
          </Tab>
          <Tab value="resource" count={resourceAttributes.length}>
            Resource
          </Tab>
          <Tab value="json">JSON</Tab>
        </TabsList>
        <TabsPanel value="attributes">
          <AttributeList attributes={attributes} />
          <dl className={`py-1.5 ${attributes.length > 0 ? "mt-2 border-t border-line" : ""}`}>
            <Row label="Span ID" value={span.spanId} />
            {span.parentSpanId !== null && <Row label="Parent span ID" value={span.parentSpanId} />}
            {span.scopeName && (
              <Row label="Scope" value={`${span.scopeName} ${span.scopeVersion}`.trim()} />
            )}
          </dl>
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
            <div key={index} className="border-b border-grid pb-1.5">
              <h3 className="px-3.5 py-1 font-mono text-small break-all">
                <Link
                  to="/traces/$traceId"
                  params={{ traceId: link.traceId ?? "" }}
                  search={{ span: link.spanId }}
                  className="underline"
                >
                  {link.traceId} / {link.spanId}
                </Link>
              </h3>
              <AttributeList attributes={link.attributes ?? []} />
            </div>
          ))}
        </TabsPanel>
        <TabsPanel value="resource">
          {resourceAttributes.length === 0 && <Empty>No resource attributes.</Empty>}
          <AttributeList attributes={resourceAttributes} />
        </TabsPanel>
        <TabsPanel value="json">
          <pre className="overflow-x-auto px-3.5 py-1 font-mono text-small">{json}</pre>
        </TabsPanel>
      </Tabs>
    </section>
  );
}

/** Details of a row that stands for repeated calls. */
export function GroupDetails({ node, onClose }: SpanDetailsProps) {
  const { span, label, start, children = [] } = node;
  const durations = children.map(({ duration }) => duration);
  const total = durations.reduce((sum, duration) => sum + duration, 0);

  return (
    <section aria-label="Span details" className="h-full overflow-auto">
      <Header
        title={`${label} ×${children.length}`}
        service={span.service}
        kind={SPAN_KINDS[span.kind]}
        onClose={onClose}
      />
      <Facts
        facts={[
          ["Start", formatDuration(start)],
          ["Added up", formatDuration(total)],
          ["Average", formatDuration(total / children.length)],
          ["Shortest", formatDuration(Math.min(...durations))],
          ["Longest", formatDuration(Math.max(...durations))],
        ]}
      />
      <p className="border-t border-line px-3.5 py-2 text-muted">
        One span made the same call {children.length} times. If it loads data, a single call for
        everything may be faster. Expand the row to see each call.
      </p>
    </section>
  );
}

interface HeaderProps {
  title: string;
  service: string;
  kind?: string;
  actions?: ReactNode;
  onClose: () => void;
}

function Header({ title, service, kind, actions, onClose }: HeaderProps) {
  return (
    <div className="flex items-start gap-1.5 ps-3.5 pe-2 pt-2">
      <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 py-0.75">
        <h2 className="min-w-0 text-sm font-semibold wrap-anywhere">{title}</h2>
        <span className="flex min-w-0 text-muted">
          <ServiceName service={service} />
          {kind && `, ${kind}`}
        </span>
      </div>
      <div className="ml-auto flex">
        {actions}
        <IconButton icon="close" label="Close details" onClick={onClose} />
      </div>
    </div>
  );
}

function Facts({ facts }: { facts: [label: string, value: string][] }) {
  return (
    <dl className="flex flex-wrap gap-x-4.5 px-3.5 pt-0.5 pb-2.5 text-muted tabular-nums">
      {facts.map(([label, value]) => (
        <div key={label} className="flex gap-1">
          <dt>{label}</dt>
          <dd className="text-ink">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function Failure({ span }: { span: Span }) {
  const [showAll, setShowAll] = useState(false);
  const exception = span.events.find(isException)?.attributes;
  const title = findAttribute(exception, "exception.type") || errorLabel(span);
  const message = findAttribute(exception, "exception.message") || span.statusMessage;
  const stack = findAttribute(exception, "exception.stacktrace");
  if (!title) return null;

  const lines = stack.split("\n").filter((line) => line.trim() !== "");
  // JavaScript and Java repeat the error above its frames.
  const frames = lines[0]?.includes(title) ? lines.slice(1) : lines;
  const hiddenCount = showAll ? 0 : Math.max(frames.length - FRAMES_SHOWN, 0);

  return (
    <div className="group relative border-y border-[#f3cdd8] bg-[#fdf0f3] px-3.5 pt-2 pb-2.5">
      <p className="wrap-anywhere">
        <span className="font-semibold text-error-ink">{title}</span> {message}
      </p>
      {frames.length > 0 && (
        <div className="mt-1 font-mono text-small leading-[18px] text-muted">
          <pre className="wrap-anywhere whitespace-pre-wrap">
            {frames
              .slice(0, frames.length - hiddenCount)
              .map((frame) => frame.replace(/^\s+at /, "at "))
              .join("\n")}
          </pre>
          {hiddenCount > 0 && (
            <button type="button" onClick={() => setShowAll(true)} className="text-ink underline">
              {hiddenCount} more {hiddenCount === 1 ? "frame" : "frames"}
            </button>
          )}
        </div>
      )}
      <HoverCopy
        text={stack || [title, message].filter(Boolean).join(": ")}
        label="Copy error"
        className="top-1 right-2 bg-[#fdf0f3]"
      />
    </div>
  );
}

function Event({ event, span }: { event: SpanEvent; span: Span }) {
  const offset = BigInt(event.timeUnixNano ?? 0) - BigInt(span.startTimeUnixNano);
  return (
    <div className="border-b border-grid pb-1.5">
      <h3 className="flex gap-3 px-3.5 py-1 font-medium">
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

function Tab({ value, count, children }: { value: string; count?: number; children: string }) {
  return (
    <TabsTab value={value} className="tab">
      {children} {count ? count : null}
    </TabsTab>
  );
}

function AttributeList({ attributes }: { attributes: Attribute[] }) {
  return (
    attributes.length > 0 && (
      <dl>
        {attributes.map(({ key = "", value }) => (
          <Row key={key} label={key} value={formatAttribute(value)} />
        ))}
      </dl>
    )
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="group relative grid grid-cols-[172px_minmax(0,1fr)] px-3.5 py-0.75 leading-[19px] hover:bg-hover">
      <dt className="wrap-anywhere text-muted">{label}</dt>
      <dd className="font-mono text-small leading-[19px] wrap-anywhere whitespace-pre-wrap">
        {value}
      </dd>
      <HoverCopy text={value} label={`Copy ${label}`} className="top-0 right-1 bg-hover" />
    </div>
  );
}

/** A copy button that shows up when its row is pointed at or focused. */
function HoverCopy({ text, label, className }: { text: string; label: string; className: string }) {
  return (
    <span
      className={`absolute opacity-0 group-hover:opacity-100 focus-within:opacity-100 ${className}`}
    >
      <CopyButton text={text} label={label} />
    </span>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="px-3.5 py-1 text-muted">{children}</p>;
}
