import type { DescMessage, JsonObject } from "@bufbuild/protobuf";
import Database from "better-sqlite3";
import { Hono } from "hono";
import type { Context } from "hono";
import { HTTPException } from "hono/http-exception";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import { decodeJson, decodeProtobuf, encodeProtobuf } from "./encoding.ts";
import { StatusSchema } from "./gen/google/rpc/status_pb.js";
import { gunzipBody, limitBody } from "./middleware.ts";
import { PROJECT_HEADER } from "./constants.ts";
import { projectOf } from "./projects.ts";
import { InvalidRequest, MAX_BODY_BYTES, receive } from "./signals.ts";
import type { Signal } from "./signals.ts";

const MAX_REASON_LENGTH = 200;
const JSON_CONTENT_TYPE = contentTypePattern("json");
const PROTOBUF_CONTENT_TYPE = contentTypePattern("x-protobuf");

export function createReceiver<Input extends DescMessage>(
  signal: Signal<Input>,
  maxBodyBytes = MAX_BODY_BYTES,
) {
  const { input, output } = signal.method;
  const receiver = new Hono();

  receiver.post("/", limitBody(maxBodyBytes), gunzipBody(maxBodyBytes), async (c) => {
    const projectId = projectOf(c.req.header(PROJECT_HEADER));
    return reply(c, output, receive(signal, await decodeBody(c, input), projectId));
  });

  receiver.onError((error, c) => {
    if (error instanceof HTTPException) {
      return reply(c, StatusSchema, { message: error.message }, error.status);
    } else if (error instanceof InvalidRequest) {
      return reply(c, StatusSchema, badRequest(error), 400);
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

function badRequest({ message, violations }: InvalidRequest) {
  return {
    message,
    details: [
      {
        "@type": "type.googleapis.com/google.rpc.BadRequest",
        fieldViolations: violations.map(({ field, description }) => ({ field, description })),
      },
    ],
  };
}
