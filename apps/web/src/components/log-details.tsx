import { hideLogSecrets } from "@otel-gui/api/hide-secrets";
import { Link } from "@tanstack/react-router";
import { Tabs, TabsList, TabsPanel } from "@ui-sdk/react/tabs";
import { cn } from "../lib/cn.ts";
import { formatDateTime } from "../lib/format.ts";
import { levelOf } from "../lib/log-filters.ts";
import type { Log } from "../lib/queries.ts";
import { AttributeList, DetailsHeader, Empty, Row, Tab } from "./details.tsx";
import { CopyButton } from "./icon-button.tsx";
import { LogLevel } from "./log-level.tsx";

interface LogDetailsProps {
  log: Log;
  onClose: () => void;
}

export function LogDetails({ log, onClose }: LogDetailsProps) {
  const { body, eventName, service, severity, severityText, traceId, spanId } = log;
  const { attributes, resourceAttributes, scopeName, scopeVersion } = log;
  const json = JSON.stringify(hideLogSecrets(log), null, 2);

  return (
    <section aria-label="Log details" className="h-full overflow-auto">
      <DetailsHeader
        title={
          eventName ||
          `${levelOf(severity).name === "unknown" ? "" : levelOf(severity).label} log`.trim()
        }
        service={service}
        actions={<CopyButton text={json} label="Copy log, without secrets" />}
        onClose={onClose}
      />
      <div className="flex flex-wrap gap-x-4.5 px-3.5 pt-0.5 pb-2.5 text-muted tabular-nums">
        <LogLevel severity={severity} />
        <span className="text-ink">{formatDateTime(log.timeUnixNano)}</span>
        {traceId !== null && (
          <Link
            to="/traces/$traceId"
            params={{ traceId }}
            search={{ span: spanId ?? undefined }}
            className="text-ink underline"
          >
            Open its trace
          </Link>
        )}
      </div>
      {body && (
        <pre className="border-y border-line bg-chrome px-3.5 py-2 font-mono text-small wrap-anywhere whitespace-pre-wrap">
          {body}
        </pre>
      )}
      <Tabs defaultValue="attributes">
        <TabsList
          aria-label="Log data"
          className="sticky top-0 z-10 mb-1.5 flex gap-4.5 overflow-x-auto border-b border-line bg-paper px-3.5"
        >
          <Tab value="attributes" count={attributes.length}>
            Attributes
          </Tab>
          <Tab value="resource" count={resourceAttributes.length}>
            Resource
          </Tab>
          <Tab value="json">JSON</Tab>
        </TabsList>
        <TabsPanel value="attributes">
          <AttributeList attributes={attributes} searchIn="logs" />
          <dl className={cn("py-1.5", attributes.length > 0 && "mt-2 border-t border-line")}>
            {severityText && <Row label="Severity" value={severityText} />}
            {traceId !== null && (
              <Row label="Trace ID" value={traceId} query={traceId} searchIn="logs" />
            )}
            {spanId !== null && <Row label="Span ID" value={spanId} />}
            {scopeName && <Row label="Scope" value={`${scopeName} ${scopeVersion}`.trim()} />}
          </dl>
        </TabsPanel>
        <TabsPanel value="resource">
          {resourceAttributes.length === 0 && <Empty>No resource attributes.</Empty>}
          <AttributeList attributes={resourceAttributes} searchIn="logs" />
        </TabsPanel>
        <TabsPanel value="json">
          <pre className="overflow-x-auto px-3.5 py-1 font-mono text-small">{json}</pre>
        </TabsPanel>
      </Tabs>
    </section>
  );
}
