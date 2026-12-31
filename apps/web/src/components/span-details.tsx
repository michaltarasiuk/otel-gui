import { useQuery } from "@tanstack/react-query";
import { Tabs, TabsList, TabsPanel } from "@ui-sdk/react/tabs";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { errorLabel, findAttribute, isException } from "../lib/attributes.ts";
import type { SpanEvent } from "../lib/attributes.ts";
import { curlCommand } from "../lib/curl.ts";
import { formatDuration, nanosToMillis } from "../lib/format.ts";
import { traceLogsQuery, usualDurationQuery } from "../lib/queries.ts";
import type { Span } from "../lib/queries.ts";
import type { SpanNode } from "../lib/span-tree.ts";
import { AttributeList, DetailsHeader, Empty, Facts, Row, Tab } from "./details.tsx";
import { CopyButton } from "./icon-button.tsx";
import { SpanLogs } from "./span-logs.tsx";

const SPAN_KINDS = ["", "internal", "server", "client", "producer", "consumer"];
const FRAMES_SHOWN = 3;
const MIN_SLOWDOWN = 2;

interface SpanDetailsProps {
  node: SpanNode;
  onClose: () => void;
}

export function SpanDetails({ node, onClose }: SpanDetailsProps) {
  const { span, start, duration, selfTime } = node;
  const { attributes, events, links, resourceAttributes } = span;
  const json = JSON.stringify(span, null, 2);
  const curl = curlCommand(span);
  const { data: usual = null } = useQuery(usualDurationQuery(span));
  const { data: traceLogs = [] } = useQuery(traceLogsQuery(span.traceId));
  const logs = traceLogs.filter(({ spanId }) => spanId === span.spanId);
  const slowdown = usual ? duration / usual : 0;

  return (
    <section aria-label="Span details" className="h-full overflow-auto">
      <DetailsHeader
        title={span.name}
        service={span.service}
        kind={SPAN_KINDS[span.kind]}
        actions={
          <>
            {curl && <CopyButton text={curl} label="Copy as cURL" icon="terminal" />}
            <CopyButton text={json} label="Copy span" />
          </>
        }
        onClose={onClose}
      />
      <Facts
        facts={[
          ["Start", formatDuration(start)],
          ["Duration", formatDuration(duration)],
          ["Self", formatDuration(selfTime)],
          ["Usually", usual === null ? "–" : formatDuration(usual)],
        ]}
      >
        {slowdown >= MIN_SLOWDOWN && (
          <span className="rounded-sm bg-error-soft px-1.5 font-medium text-error-ink">
            {slowdown.toFixed(1)}× slower than usual
          </span>
        )}
      </Facts>
      <Failure span={span} />
      <Tabs defaultValue="attributes">
        <TabsList
          aria-label="Span data"
          className="sticky top-0 z-10 mb-1.5 flex gap-3.5 overflow-x-auto border-b border-line bg-paper px-3.5"
        >
          <Tab value="attributes" count={attributes.length}>
            Attributes
          </Tab>
          <Tab value="events" count={events.length}>
            Events
          </Tab>
          <Tab value="logs" count={logs.length}>
            Logs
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
          <AttributeList attributes={attributes} searchIn="traces" />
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
        <TabsPanel value="logs">
          <SpanLogs logs={logs} span={span} />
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
          <AttributeList attributes={resourceAttributes} searchIn="traces" />
        </TabsPanel>
        <TabsPanel value="json">
          <pre className="overflow-x-auto px-3.5 py-1 font-mono text-small">{json}</pre>
        </TabsPanel>
      </Tabs>
    </section>
  );
}

export function GroupDetails({ node, onClose }: SpanDetailsProps) {
  const { span, label, start, children = [] } = node;
  const durations = children.map(({ duration }) => duration);
  const total = durations.reduce((sum, duration) => sum + duration, 0);

  return (
    <section aria-label="Span details" className="h-full overflow-auto">
      <DetailsHeader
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
    <div className="group relative border-y border-error-line bg-error-soft px-3.5 pt-2 pb-2.5">
      <p className="wrap-anywhere">
        <span className="font-semibold text-error-ink">{title}</span> {message}
      </p>
      {frames.length > 0 && (
        <div className="mt-1 font-mono text-small leading-4.5 text-muted">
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
        className="top-1 right-2 bg-error-soft"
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

function HoverCopy({ text, label, className }: { text: string; label: string; className: string }) {
  return (
    <span
      className={`absolute opacity-0 group-hover:opacity-100 focus-within:opacity-100 ${className}`}
    >
      <CopyButton text={text} label={label} />
    </span>
  );
}
