import { toJson } from "@bufbuild/protobuf";
import * as z from "zod";
import type { ExportTraceServiceRequest } from "./gen/opentelemetry/proto/collector/trace/v1/trace_service_pb.js";
import { KeyValueSchema } from "./gen/opentelemetry/proto/common/v1/common_pb.js";
import type {
  InstrumentationScope,
  KeyValue,
} from "./gen/opentelemetry/proto/common/v1/common_pb.js";
import type { Resource } from "./gen/opentelemetry/proto/resource/v1/resource_pb.js";
import { Span_EventSchema, Span_LinkSchema } from "./gen/opentelemetry/proto/trace/v1/trace_pb.js";
import type { Span, Span_Link } from "./gen/opentelemetry/proto/trace/v1/trace_pb.js";

export type SpanRow = ReturnType<typeof toRow>;
export interface Violation {
  field: string;
  description: string;
}

export const MAX_REPORTED_VIOLATIONS = 20;
export const NON_ZERO = /[^0]/;

const traceId = hexId(32);
const spanId = hexId(16);
export const unixNano = z
  .int64("must be between 1 and 2^63-1")
  .positive("must be between 1 and 2^63-1");

const ValidSpan = z.object({
  traceId,
  spanId,
  parentSpanId: spanId.nullable(),
  startTimeUnixNano: unixNano,
  endTimeUnixNano: unixNano,
});

function hexId(digits: number) {
  const pattern = new RegExp(`^(?=0*${NON_ZERO.source})[0-9a-f]{${digits}}$`);
  return z.string().regex(pattern, `must be ${digits} hex digits, not all zero`);
}

export function parseTraces({ resourceSpans }: ExportTraceServiceRequest) {
  const spans: SpanRow[] = [];
  const violations: Violation[] = [];
  let rejectedSpans = 0;

  for (const [r, { resource, scopeSpans }] of resourceSpans.entries()) {
    const resourceFields = describeResource(resource);

    for (const [s, { scope, spans: candidates }] of scopeSpans.entries()) {
      for (const [i, candidate] of candidates.entries()) {
        const row = toRow(candidate, scope, resourceFields);
        const { error } = ValidSpan.safeParse(row);

        if (!error) {
          spans.push(row);
        } else {
          rejectedSpans += 1;
          for (const { path, message } of error.issues) {
            if (violations.length === MAX_REPORTED_VIOLATIONS) break;
            const field = `resourceSpans[${r}].scopeSpans[${s}].spans[${i}].${path.join(".")}`;
            violations.push({ field, description: message });
          }
        }
      }
    }
  }

  return { spans, rejectedSpans, violations };
}

export function describeResource(resource: Resource | undefined) {
  const attributes = resource?.attributes ?? [];
  const service = attributes.find(({ key }) => key === "service.name")?.value?.value;
  return {
    service: (service?.case === "stringValue" && service.value) || "unknown_service",
    resourceAttributes: attributesToJson(attributes),
  };
}

function toRow(
  span: Span,
  scope: InstrumentationScope | undefined,
  resourceFields: { service: string; resourceAttributes: string },
) {
  const parentSpanId = toHex(span.parentSpanId);
  return {
    ...resourceFields,
    traceId: toHex(span.traceId),
    spanId: toHex(span.spanId),
    parentSpanId: NON_ZERO.test(parentSpanId) ? parentSpanId : null,
    name: span.name,
    kind: span.kind,
    startTimeUnixNano: span.startTimeUnixNano,
    endTimeUnixNano: span.endTimeUnixNano,
    statusCode: span.status?.code ?? 0,
    statusMessage: span.status?.message ?? "",
    scopeName: scope?.name ?? "",
    scopeVersion: scope?.version ?? "",
    attributes: attributesToJson(span.attributes),
    events: JSON.stringify(span.events.map((event) => toJson(Span_EventSchema, event))),
    links: JSON.stringify(span.links.map(linkToJson)),
  };
}

export function attributesToJson(attributes: KeyValue[]) {
  return JSON.stringify(attributes.map((attribute) => toJson(KeyValueSchema, attribute)));
}

function linkToJson(link: Span_Link) {
  return {
    ...toJson(Span_LinkSchema, link),
    traceId: toHex(link.traceId),
    spanId: toHex(link.spanId),
  };
}

export function toHex(bytes: Uint8Array) {
  return Buffer.from(bytes).toString("hex");
}
