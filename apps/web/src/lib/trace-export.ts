import { hideLogSecrets, hideSpanSecrets } from "@otel-gui/api/hide-secrets";
import { toOtlp } from "@otel-gui/api/trace-file";
import { api, projectHeaders } from "./api.ts";
import type { Log, Span } from "./queries.ts";

export interface TraceData {
  spans: Span[];
  logs: Log[];
}

interface Document {
  text: string;
  traceIds: string[];
  hasLogs: boolean;
}

const LINE_BREAK = /\r?\n/;

export function withoutSecrets({ spans, logs }: TraceData): TraceData {
  return { spans: spans.map(hideSpanSecrets), logs: logs.map(hideLogSecrets) };
}

export function traceToJson({ spans, logs }: TraceData) {
  return JSON.stringify(toOtlp(spans, logs), null, 2);
}

export function saveFile(name: string, type: string, content: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

export function fileName(name: string, traceId: string) {
  const words = name.toLowerCase().match(/[a-z0-9]+/g) ?? [];
  return [...words, traceId.slice(0, 8)].join("-");
}

export async function importTraces(content: string) {
  const documents = readDocuments(content);
  const traceIds = [...new Set(documents.flatMap((document) => document.traceIds))];
  if (traceIds.length === 0) throw new Error("There are no OpenTelemetry traces in this file.");

  for (const { text, traceIds: ownIds, hasLogs } of documents) {
    const areLogsNew = hasLogs && !(await hasStoredLogs(ownIds));
    if (ownIds.length > 0) await send("traces", text);
    if (areLogsNew) await send("logs", text);
  }
  return traceIds;
}

export function readDocuments(content: string): Document[] {
  const whole = readDocument(content);
  return whole ? [whole] : content.split(LINE_BREAK).flatMap((line) => readDocument(line) ?? []);
}

function readDocument(text: string): Document | null {
  try {
    const { resourceSpans = [], resourceLogs = [] } = JSON.parse(text);
    const traceIds = resourceSpans.flatMap(
      ({ scopeSpans = [] }: { scopeSpans?: { spans?: { traceId: string }[] }[] }) =>
        scopeSpans.flatMap(({ spans = [] }) => spans.map(({ traceId }) => traceId)),
    );
    return { text, traceIds: [...new Set<string>(traceIds)], hasLogs: resourceLogs.length > 0 };
  } catch {
    return null;
  }
}

async function hasStoredLogs(traceIds: string[]) {
  for (const traceId of traceIds) {
    const res = await api.logs.$get({ query: { traceId, limit: "1" } });
    if (res.ok && (await res.json()).logs.length > 0) return true;
  }
  return false;
}

async function send(signal: "traces" | "logs", body: string) {
  const res = await fetch(`/v1/${signal}`, {
    method: "POST",
    headers: { "content-type": "application/json", ...projectHeaders() },
    body,
  });
  if (!res.ok) {
    const { message } = (await res.json()) as { message?: string };
    throw new Error(message ?? `API responded with ${res.status}`);
  }
}
