import type { Database } from "better-sqlite3";
import { attributeText } from "./attributes.ts";
import type { KeyValueJson } from "./gen/opentelemetry/proto/common/v1/common_pb.js";
import { IS_DATABASE_CALL } from "./service-map.ts";

interface RequestSpan {
  traceId: string;
  spanId: string;
  service: string;
  name: string;
  attributes: string;
  start: bigint;
  end: bigint;
}

const MAX_CALLS = 200;
const MAX_CANDIDATES = 50;
const MAX_LENGTH_NANOS = 60_000_000_000n;
const REQUEST_COLUMNS = `
  trace_id AS traceId, span_id AS spanId, service, name, attributes,
  start_time_unix_nano AS start, end_time_unix_nano AS end`;

export const IS_CLIENT_CALL = `kind = 3 AND NOT ${IS_DATABASE_CALL}`;
const IS_ROOT_REQUEST = "parent_span_id IS NULL AND kind = 2";
const HAS_NO_CHILD = `NOT EXISTS (
  SELECT 1
  FROM spans AS child
  WHERE child.project_id = call.project_id
    AND child.trace_id = call.trace_id
    AND child.parent_span_id = call.span_id
)`;

export function separatedTraces(db: Database, projectId: string, traceId: string) {
  const calls = db
    .prepare<Record<string, unknown>, RequestSpan>(
      `SELECT ${REQUEST_COLUMNS}
      FROM spans AS call
      WHERE project_id = @projectId AND trace_id = @traceId AND ${IS_CLIENT_CALL} AND ${HAS_NO_CHILD}
      ORDER BY start_time_unix_nano
      LIMIT ${MAX_CALLS}`,
    )
    .all({ projectId, traceId });
  const requestsDuring = db.prepare<Record<string, unknown>, RequestSpan>(
    `SELECT ${REQUEST_COLUMNS}
    FROM spans
    WHERE project_id = @projectId
      AND ${IS_ROOT_REQUEST}
      AND start_time_unix_nano BETWEEN @start AND @end
      AND end_time_unix_nano <= @end
      AND trace_id <> @traceId
    ORDER BY start_time_unix_nano
    LIMIT ${MAX_CANDIDATES}`,
  );
  const matched = new Set<string>();
  const called = calls.flatMap((call) => {
    const { start, end } = call;
    const request = requestsDuring
      .all({ projectId, traceId, start, end })
      .find((candidate) => !matched.has(candidate.traceId) && isSameRequest(call, candidate));
    if (request) matched.add(request.traceId);
    return request ? [{ ...describe(request), callId: call.spanId }] : [];
  });

  const root = db
    .prepare<Record<string, unknown>, RequestSpan>(
      `SELECT ${REQUEST_COLUMNS}
      FROM spans
      WHERE project_id = @projectId AND trace_id = @traceId AND ${IS_ROOT_REQUEST}
      LIMIT 1`,
    )
    .get({ projectId, traceId });
  const caller =
    root &&
    db
      .prepare<Record<string, unknown>, RequestSpan>(
        `SELECT ${REQUEST_COLUMNS}
        FROM spans AS call
        WHERE project_id = @projectId
          AND ${IS_CLIENT_CALL}
          AND start_time_unix_nano BETWEEN @earliest AND @start
          AND end_time_unix_nano >= @end
          AND trace_id <> @traceId
          AND ${HAS_NO_CHILD}
        ORDER BY start_time_unix_nano DESC
        LIMIT ${MAX_CANDIDATES}`,
      )
      .all({
        projectId,
        traceId,
        start: root.start,
        end: root.end,
        earliest: root.start - MAX_LENGTH_NANOS,
      })
      .find((candidate) => isSameRequest(candidate, root));

  return { called, caller: caller ? describe(caller) : null };
}

function isSameRequest(call: RequestSpan, request: RequestSpan) {
  const sent = requestOf(call);
  const received = requestOf(request);
  return sent.path !== "" && sent.path === received.path && sent.method === received.method;
}

function requestOf(span: RequestSpan) {
  const attributes = JSON.parse(span.attributes) as KeyValueJson[];
  const read = (...keys: string[]) =>
    keys.map((key) => attributeText(attributes, key)).find((text) => text !== "") ?? "";
  const url = read("url.full", "http.url", "url.path", "http.target");
  return {
    method: read("http.request.method", "http.method"),
    path: URL.parse(url, "http://localhost")?.pathname ?? "",
  };
}

function describe({ traceId, spanId, service, name }: RequestSpan) {
  return { traceId, spanId, service, name };
}
