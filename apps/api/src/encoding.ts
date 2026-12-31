import { createRegistry, fromBinary, fromJson, toBinary } from "@bufbuild/protobuf";
import type { DescMessage, JsonObject } from "@bufbuild/protobuf";
import { BadRequestSchema } from "./gen/google/rpc/error_details_pb.js";
import { ExportTraceServiceRequestSchema } from "./gen/opentelemetry/proto/collector/trace/v1/trace_service_pb.js";

const INT64_KEYS = new Set(["startTimeUnixNano", "endTimeUnixNano", "timeUnixNano", "intValue"]);
const ID_KEYS = new Set(["traceId", "spanId", "parentSpanId"]);
const REGISTRY = createRegistry(BadRequestSchema);

export function decodeJson(body: Uint8Array) {
  const json = JSON.parse(Buffer.from(body).toString(), toProtobufJson);
  return fromJson(ExportTraceServiceRequestSchema, json, { ignoreUnknownFields: true });
}

export function decodeProtobuf(body: Uint8Array) {
  return fromBinary(ExportTraceServiceRequestSchema, body);
}

export function encodeProtobuf(schema: DescMessage, message: JsonObject) {
  return toBinary(schema, fromJson(schema, message, { registry: REGISTRY }));
}

// OTLP JSON has hex ids where protobuf JSON has base64, and JSON.parse rounds large integers.
function toProtobufJson(key: string, value: unknown, context?: { source?: string }) {
  if (typeof value === "string" && ID_KEYS.has(key)) {
    return Buffer.from(value, "hex").toString("base64");
  } else if (typeof value === "number" && INT64_KEYS.has(key) && !Number.isSafeInteger(value)) {
    return context?.source;
  } else {
    return value;
  }
}
