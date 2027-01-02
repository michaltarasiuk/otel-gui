import { hideSpanSecrets } from "@otel-gui/api/hide-secrets";
import { useQuery } from "@tanstack/react-query";
import { Tabs, TabsList, TabsPanel } from "@ui-sdk/react/tabs";
import { Link } from "@tanstack/react-router";
import { readAiCall } from "#/lib/ai-calls.ts";
import { errorLabel, findAttribute, isException } from "#/lib/attributes.ts";
import type { SpanEvent } from "#/lib/attributes.ts";
import { cn } from "#/lib/cn.ts";
import { curlCommand } from "#/lib/curl.ts";
import { formatDuration, nanosToMillis } from "#/lib/format.ts";
import { traceLogsQuery, usualDurationQuery } from "#/lib/queries.ts";
import type { Span } from "#/lib/queries.ts";
import { useQueryState } from "#/lib/query-state.ts";
import type { SpanNode } from "#/lib/span-tree.ts";
import { AiMessages } from "./ai-messages.tsx";
import { AttributeList, DetailsHeader, Empty, Facts, Row, Tab } from "./details.tsx";
import { ErrorBox } from "./error-box.tsx";
import { CopyButton } from "./icon-button.tsx";
import { SpanLogs } from "./span-logs.tsx";

const SPAN_KINDS = ["", "internal", "server", "client", "producer", "consumer"];
const MIN_SLOWDOWN = 2;

interface SpanDetailsProps {
  node: SpanNode;
  onClose: () => void;
}

export function SpanDetails({ node, onClose }: SpanDetailsProps) {
  const { span, start, duration, selfTime } = node;
  const { attributes, events, links, resourceAttributes } = span;
  const shared = hideSpanSecrets(span);
  const json = JSON.stringify(shared, null, 2);
  const aiCall = readAiCall(span);
  const curl = curlCommand(shared);
  const { data: usual = null } = useQuery(usualDurationQuery(span));
  const { data: traceLogs, isError: areLogsMissing } = useQueryState(traceLogsQuery(span.traceId));
  const logs = traceLogs?.filter(({ spanId }) => spanId === span.spanId);
  const slowdown = usual ? duration / usual : 0;

  return (
    <section aria-label="Span details" className="h-full overflow-auto">
      <DetailsHeader
        title={node.label}
        service={span.service}
        kind={SPAN_KINDS[span.kind]}
        actions={
          <>
            {curl && (
              <CopyButton text={curl} label="Copy as cURL, without secrets" icon="terminal" />
            )}
            <CopyButton text={json} label="Copy span, without secrets" />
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
      <Tabs defaultValue={aiCall ? "messages" : "attributes"}>
        <TabsList
          aria-label="Span data"
          className="sticky top-0 z-10 mb-1.5 flex gap-3 overflow-x-auto border-b border-line bg-paper px-3.5"
        >
          {aiCall && (
            <Tab value="messages" count={aiCall.messages.length + aiCall.answer.length}>
              Messages
            </Tab>
          )}
          <Tab value="attributes" count={attributes.length}>
            Attributes
          </Tab>
          <Tab value="events" count={events.length}>
            Events
          </Tab>
          <Tab value="logs" count={logs?.length}>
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
        {aiCall && (
          <TabsPanel value="messages">
            <AiMessages call={aiCall} />
          </TabsPanel>
        )}
        <TabsPanel value="attributes">
          <AttributeList attributes={attributes} searchIn="traces" />
          <dl className={cn("py-1.5", attributes.length > 0 && "mt-2 border-t border-line")}>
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
          <SpanLogs logs={logs} isError={areLogsMissing} span={span} />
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
  const exception = span.events.find(isException)?.attributes;
  const title = findAttribute(exception, "exception.type") || errorLabel(span);
  if (!title) return null;

  return (
    <ErrorBox
      title={title}
      message={findAttribute(exception, "exception.message") || span.statusMessage}
      stack={findAttribute(exception, "exception.stacktrace")}
    />
  );
}

function Event({ event, span }: { event: SpanEvent; span: Span }) {
  const offset = BigInt(event.timeUnixNano ?? 0) - BigInt(span.startTimeUnixNano);
  return (
    <div className="border-b border-grid pb-1.5">
      <h3 className="flex gap-3 px-3.5 py-1 font-medium">
        {event.name}
        <span
          className="ms-auto font-normal text-muted tabular-nums"
          title="After the start of the span"
        >
          +{formatDuration(nanosToMillis(offset))}
        </span>
      </h3>
      <AttributeList attributes={event.attributes ?? []} />
    </div>
  );
}
