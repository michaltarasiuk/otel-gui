import type { getSpans } from "./db.ts";
import type { listLogs } from "./log-store.ts";

type Span = ReturnType<typeof getSpans>[number];
type Log = ReturnType<typeof listLogs>[number];
type Origin = Pick<Span, "resourceAttributes" | "scopeName" | "scopeVersion">;

export function toOtlp(spans: Span[], logs: Log[]) {
  return {
    resourceSpans: byOrigin(spans).map(({ resource, scope, items }) => ({
      resource,
      scopeSpans: [
        {
          scope,
          spans: items.map((span) => ({
            traceId: span.traceId,
            spanId: span.spanId,
            parentSpanId: span.parentSpanId ?? undefined,
            name: span.name,
            kind: span.kind,
            startTimeUnixNano: span.startTimeUnixNano,
            endTimeUnixNano: span.endTimeUnixNano,
            attributes: span.attributes,
            events: span.events,
            links: span.links,
            status: { code: span.statusCode, message: span.statusMessage },
          })),
        },
      ],
    })),
    resourceLogs: byOrigin(logs).map(({ resource, scope, items }) => ({
      resource,
      scopeLogs: [
        {
          scope,
          logRecords: items.map((log) => ({
            timeUnixNano: log.timeUnixNano,
            severityNumber: log.severity,
            severityText: log.severityText,
            eventName: log.eventName,
            body: { stringValue: log.body },
            attributes: log.attributes,
            traceId: log.traceId ?? undefined,
            spanId: log.spanId ?? undefined,
          })),
        },
      ],
    })),
  };
}

function byOrigin<Item extends Origin>(items: Item[]) {
  const groups = Map.groupBy(items, ({ resourceAttributes, scopeName, scopeVersion }) =>
    JSON.stringify([resourceAttributes, scopeName, scopeVersion]),
  );
  return [...groups.values()].map((group) => {
    const { resourceAttributes, scopeName, scopeVersion } = group[0]!;
    return {
      resource: { attributes: resourceAttributes },
      scope: { name: scopeName, version: scopeVersion },
      items: group,
    };
  });
}
