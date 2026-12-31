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
const REGISTRY = createRegistry(BadRequestSchema);

export function decodeJson<Schema extends DescMessage>(
  schema: Schema,
  body: Uint8Array,
): MessageShape<Schema> {
  const json = JSON.parse(Buffer.from(body).toString(), toProtobufJson);
  return fromJson(schema, json, { ignoreUnknownFields: true });
}

export function decodeProtobuf<Schema extends DescMessage>(
  schema: Schema,
  body: Uint8Array,
): MessageShape<Schema> {
  return fromBinary(schema, body);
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
  } else if (typeof value === "string") {
    return value.toWellFormed();
  } else {
    return value;
  }
}
