import { createRegistry, fromBinary, fromJson, toBinary } from "@bufbuild/protobuf";
import type { DescMessage, JsonObject, MessageShape } from "@bufbuild/protobuf";
import { BadRequestSchema } from "./gen/google/rpc/error_details_pb.js";

const INT64_KEYS = new Set([
  "startTimeUnixNano",
  "endTimeUnixNano",
  "timeUnixNano",
  "observedTimeUnixNano",
  "intValue",
  "asInt",
]);
const ID_KEYS = new Set(["traceId", "spanId", "parentSpanId"]);
const registry = createRegistry(BadRequestSchema);

export function decodeJson<T extends DescMessage>(schema: T, body: Uint8Array): MessageShape<T> {
  const json = JSON.parse(Buffer.from(body).toString(), toProtobufJson);
  return fromJson(schema, json, { ignoreUnknownFields: true });
}

export function decodeProtobuf<T extends DescMessage>(
  schema: T,
  body: Uint8Array,
): MessageShape<T> {
  return fromBinary(schema, body);
}

export function encodeProtobuf(schema: DescMessage, message: JsonObject) {
  return toBinary(schema, fromJson(schema, message, { registry }));
}

// OTLP JSON has hex ids where protobuf JSON has base64, and JSON.parse rounds large integers.
function toProtobufJson(key: string, value: unknown, context?: { source?: string }) {
  if (typeof value === "string" && ID_KEYS.has(key)) {
    return Buffer.from(value, "hex").toString("base64");
  } else if (typeof value === "number" && INT64_KEYS.has(key) && !Number.isSafeInteger(value)) {
    return context?.source;
  } else if (typeof value === "string") {
    return value.toWellFormed();
  } else {
    return value;
  }
}
