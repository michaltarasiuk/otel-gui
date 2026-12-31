import type { DescMessage, JsonObject } from "@bufbuild/protobuf";
import Database from "better-sqlite3";
import { Hono } from "hono";
import type { Context } from "hono";
import { HTTPException } from "hono/http-exception";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import { DEFAULT_PROJECT_ID, upsertSpans } from "./db.ts";
import { decodeJson, decodeProtobuf, encodeProtobuf } from "./encoding.ts";
import { StatusSchema } from "./gen/google/rpc/status_pb.js";
import { ExportTraceServiceResponseSchema } from "./gen/opentelemetry/proto/collector/trace/v1/trace_service_pb.js";
import { gunzipBody, limitBody } from "./middleware.ts";
import { parseTraces } from "./otlp.ts";
import type { Violation } from "./otlp.ts";

const MAX_BODY_BYTES = 64 * 1024 * 1024;
const MAX_REASON_LENGTH = 200;
const JSON_CONTENT_TYPE = contentTypePattern("json");
const PROTOBUF_CONTENT_TYPE = contentTypePattern("x-protobuf");

export function createTracesApp(db: Database.Database, maxBodyBytes = MAX_BODY_BYTES) {
  const traces = new Hono();

  traces.post("/", limitBody(maxBodyBytes), gunzipBody(maxBodyBytes), async (c) => {
    const { spans, rejectedSpans, violations } = parseTraces(await decodeBody(c));
    upsertSpans(db, DEFAULT_PROJECT_ID, spans);

    if (violations.length === 0) {
      return reply(c, ExportTraceServiceResponseSchema, {});
    } else if (spans.length > 0) {
      return reply(c, ExportTraceServiceResponseSchema, partialSuccess(rejectedSpans, violations));
    } else {
      return reply(c, StatusSchema, badRequest(violations), 400);
    }
  });

  traces.onError((error, c) => {
    if (error instanceof HTTPException) {
      return reply(c, StatusSchema, { message: error.message }, error.status);
    } else if (error instanceof Database.SqliteError && error.code.startsWith("SQLITE_BUSY")) {
      return reply(c, StatusSchema, { message: "Database is locked" }, 503);
    } else {
      console.error(error);
      return reply(c, StatusSchema, { message: "Internal server error" }, 500);
    }
  });

  return traces;
}

function contentTypePattern(subtype: string) {
  return new RegExp(String.raw`^application/${subtype}\s*(?:;|$)`, "i");
}

async function decodeBody(c: Context) {
  const contentType = c.req.header("content-type") ?? "";
  const body = new Uint8Array(await c.req.arrayBuffer());

  try {
    if (JSON_CONTENT_TYPE.test(contentType)) {
      return decodeJson(body);
    } else if (PROTOBUF_CONTENT_TYPE.test(contentType)) {
      return decodeProtobuf(body);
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

function badRequest(violations: Violation[]) {
  return {
    message: `Invalid trace data. ${firstProblem(violations)}`,
    details: [
      {
        "@type": "type.googleapis.com/google.rpc.BadRequest",
        fieldViolations: violations.map(({ field, description }) => ({ field, description })),
      },
    ],
  };
}

function partialSuccess(rejectedSpans: number, violations: Violation[]) {
  return {
    partialSuccess: {
      rejectedSpans: String(rejectedSpans),
      errorMessage: `Rejected ${rejectedSpans} invalid spans. ${firstProblem(violations)}`,
    },
  };
}

function firstProblem([first]: Violation[]) {
  return `First problem: ${first?.field}: ${first?.description}`;
}
