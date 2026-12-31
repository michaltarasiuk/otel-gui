import type { ExportLogsServiceRequest } from "./gen/opentelemetry/proto/collector/logs/v1/logs_service_pb.js";
import type {
  AnyValue,
  InstrumentationScope,
} from "./gen/opentelemetry/proto/common/v1/common_pb.js";
import type { LogRecord } from "./gen/opentelemetry/proto/logs/v1/logs_pb.js";
import { NANOS_PER_MILLI } from "./histogram.ts";
import {
  attributesToJson,
  describeResource,
  MAX_REPORTED_VIOLATIONS,
  NON_ZERO,
  toHex,
  unixNano,
} from "./otlp.ts";
import type { Violation } from "./otlp.ts";

export type LogRow = ReturnType<typeof toRow>;

const TRACE_ID_LENGTH = 32;
const SPAN_ID_LENGTH = 16;
const SEVERITIES = new Map([
  ["trace", 1],
  ["debug", 5],
  ["info", 9],
  ["information", 9],
  ["warn", 13],
  ["warning", 13],
  ["error", 17],
  ["fatal", 21],
  ["critical", 21],
]);

export function parseLogs({ resourceLogs }: ExportLogsServiceRequest) {
  const logs: LogRow[] = [];
  const violations: Violation[] = [];
  let rejectedLogs = 0;

  for (const [r, { resource, scopeLogs }] of resourceLogs.entries()) {
    const resourceFields = describeResource(resource);
    for (const [s, { scope, logRecords }] of scopeLogs.entries()) {
      for (const [i, record] of logRecords.entries()) {
        const row = toRow(record, scope, resourceFields);
        const { error } = unixNano.safeParse(row.timeUnixNano);
        if (!error) {
          logs.push(row);
        } else {
          rejectedLogs += 1;
          if (violations.length < MAX_REPORTED_VIOLATIONS) {
            violations.push({
              field: `resourceLogs[${r}].scopeLogs[${s}].logRecords[${i}].timeUnixNano`,
              description: error.issues[0]!.message,
            });
          }
        }
      }
    }
  }

  return { logs, rejectedLogs, violations };
}

function toRow(
  record: LogRecord,
  scope: InstrumentationScope | undefined,
  resourceFields: { service: string; resourceAttributes: string },
) {
  const { timeUnixNano, observedTimeUnixNano, severityNumber, severityText } = record;
  return {
    ...resourceFields,
    timeUnixNano: timeUnixNano || observedTimeUnixNano || BigInt(Date.now()) * NANOS_PER_MILLI,
    severity: severityNumber || (SEVERITIES.get(severityText.toLowerCase()) ?? 0),
    severityText,
    eventName: record.eventName,
    body: bodyText(record.body),
    traceId: toId(record.traceId, TRACE_ID_LENGTH),
    spanId: toId(record.spanId, SPAN_ID_LENGTH),
    scopeName: scope?.name ?? "",
    scopeVersion: scope?.version ?? "",
    attributes: attributesToJson(record.attributes),
  };
}

function toId(bytes: Uint8Array, length: number) {
  const id = toHex(bytes);
  return id.length === length && NON_ZERO.test(id) ? id : null;
}

function bodyText(body: AnyValue | undefined) {
  const plain = toPlain(body);
  return typeof plain === "string" ? plain : (JSON.stringify(plain) ?? "");
}

function toPlain(content: AnyValue | undefined): unknown {
  const value = content?.value;
  switch (value?.case) {
    case "arrayValue":
      return value.value.values.map(toPlain);
    case "kvlistValue":
      return Object.fromEntries(
        value.value.values.map(({ key, value: item }) => [key, toPlain(item)]),
      );
    case "intValue":
      return Number.isSafeInteger(Number(value.value)) ? Number(value.value) : String(value.value);
    case "bytesValue":
      return Buffer.from(value.value).toString("base64");
    default:
      return value?.value;
  }
}
