import type { DescMessage, JsonObject, MessageShape } from "@bufbuild/protobuf";
import Database from "better-sqlite3";
import { Hono } from "hono";
import type { Context } from "hono";
import { HTTPException } from "hono/http-exception";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import { decodeJson, decodeProtobuf, encodeProtobuf } from "./encoding.ts";
import { StatusSchema } from "./gen/google/rpc/status_pb.js";
import { gunzipBody, limitBody } from "./middleware.ts";
import type { Violation } from "./otlp.ts";

interface Signal<Request extends DescMessage> {
  requestSchema: Request;
  responseSchema: DescMessage;
  rejectedField: string;
  noun: string;
  store: (request: MessageShape<Request>) => StoredRequest;
}

interface StoredRequest {
  accepted: number;
  rejected: number;
  violations: Violation[];
}

const MAX_BODY_BYTES = 64 * 1024 * 1024;
const MAX_REASON_LENGTH = 200;
const JSON_CONTENT_TYPE = contentTypePattern("json");
const PROTOBUF_CONTENT_TYPE = contentTypePattern("x-protobuf");

export function createReceiver<Request extends DescMessage>(
  { requestSchema, responseSchema, rejectedField, noun, store }: Signal<Request>,
  maxBodyBytes = MAX_BODY_BYTES,
) {
  const receiver = new Hono();

  receiver.post("/", limitBody(maxBodyBytes), gunzipBody(maxBodyBytes), async (c) => {
    const { accepted, rejected, violations } = store(await decodeBody(c, requestSchema));

    if (violations.length === 0) {
      return reply(c, responseSchema, {});
    } else if (accepted > 0) {
      const errorMessage = `Rejected ${rejected} invalid ${noun}. ${firstProblem(violations)}`;
      return reply(c, responseSchema, {
        partialSuccess: { [rejectedField]: String(rejected), errorMessage },
      });
    } else {
      return reply(c, StatusSchema, badRequest(noun, violations), 400);
    }
  });

  receiver.onError((error, c) => {
    if (error instanceof HTTPException) {
      return reply(c, StatusSchema, { message: error.message }, error.status);
    } else if (error instanceof Database.SqliteError && error.code.startsWith("SQLITE_BUSY")) {
      return reply(c, StatusSchema, { message: "Database is locked" }, 503);
    } else {
      console.error(error);
      return reply(c, StatusSchema, { message: "Internal server error" }, 500);
    }
  });

  return receiver;
}

function contentTypePattern(subtype: string) {
  return new RegExp(String.raw`^application/${subtype}\s*(?:;|$)`, "i");
}

async function decodeBody<Schema extends DescMessage>(c: Context, schema: Schema) {
  const contentType = c.req.header("content-type") ?? "";
  const body = new Uint8Array(await c.req.arrayBuffer());

  try {
    if (JSON_CONTENT_TYPE.test(contentType)) {
      return decodeJson(schema, body);
    } else if (PROTOBUF_CONTENT_TYPE.test(contentType)) {
      return decodeProtobuf(schema, body);
    }
  } catch (error) {
    const reason = String(error).slice(0, MAX_REASON_LENGTH);
    throw new HTTPException(400, { message: `Cannot decode the request. ${reason}` });
  }

  throw new HTTPException(415, {
    message: "Content-Type must be application/json or application/x-protobuf",
  });
}

function reply(
  c: Context,
  schema: DescMessage,
  message: JsonObject,
  status: ContentfulStatusCode = 200,
) {
  if (PROTOBUF_CONTENT_TYPE.test(c.req.header("content-type") ?? "")) {
    return c.body(encodeProtobuf(schema, message), status, {
      "content-type": "application/x-protobuf",
    });
  } else {
    return c.json(message, status);
  }
}

function badRequest(noun: string, violations: Violation[]) {
  return {
    message: `Invalid ${noun}. ${firstProblem(violations)}`,
    details: [
      {
        "@type": "type.googleapis.com/google.rpc.BadRequest",
        fieldViolations: violations.map(({ field, description }) => ({ field, description })),
      },
    ],
  };
}

function firstProblem([first]: Violation[]) {
  return `First problem: ${first?.field}: ${first?.description}`;
}
