import type { DescMessage, DescMethodUnary, JsonObject, MessageShape } from "@bufbuild/protobuf";
import type { Database } from "better-sqlite3";
import { upsertSpans } from "./db.ts";
import { LogsService } from "./gen/opentelemetry/proto/collector/logs/v1/logs_service_pb.js";
import { MetricsService } from "./gen/opentelemetry/proto/collector/metrics/v1/metrics_service_pb.js";
import { TraceService } from "./gen/opentelemetry/proto/collector/trace/v1/trace_service_pb.js";
import { insertLogs } from "./log-store.ts";
import { insertPoints } from "./metric-store.ts";
import { parseLogs } from "./otlp-logs.ts";
import { parseMetrics } from "./otlp-metrics.ts";
import { parseTraces } from "./otlp.ts";
import type { Violation } from "./otlp.ts";

export interface Signal<Input extends DescMessage = DescMessage> {
  method: DescMethodUnary<Input>;
  rejectedField: string;
  noun: string;
  store(request: MessageShape<Input>, projectId: string): StoredRequest;
}

interface StoredRequest {
  accepted: number;
  rejected: number;
  violations: Violation[];
}

export class InvalidRequest extends Error {
  readonly violations: Violation[];

  constructor(noun: string, violations: Violation[]) {
    super(`Invalid ${noun}. ${firstProblem(violations)}`);
    this.violations = violations;
  }
}

export const MAX_BODY_BYTES = 64 * 1024 * 1024;

export function tracesSignal(db: Database) {
  return defineSignal({
    method: TraceService.method.export,
    rejectedField: "rejectedSpans",
    noun: "spans",
    store(request, projectId) {
      const { spans, rejectedSpans, violations } = parseTraces(request);
      upsertSpans(db, projectId, spans);
      return { accepted: spans.length, rejected: rejectedSpans, violations };
    },
  });
}

export function logsSignal(db: Database) {
  return defineSignal({
    method: LogsService.method.export,
    rejectedField: "rejectedLogRecords",
    noun: "log records",
    store(request, projectId) {
      const { logs, rejectedLogs, violations } = parseLogs(request);
      insertLogs(db, projectId, logs);
      return { accepted: logs.length, rejected: rejectedLogs, violations };
    },
  });
}

export function metricsSignal(db: Database) {
  return defineSignal({
    method: MetricsService.method.export,
    rejectedField: "rejectedDataPoints",
    noun: "data points",
    store(request, projectId) {
      const { points, rejectedPoints, violations } = parseMetrics(request);
      insertPoints(db, projectId, points);
      return { accepted: points.length, rejected: rejectedPoints, violations };
    },
  });
}

export function receive<Input extends DescMessage>(
  { store, noun, rejectedField }: Signal<Input>,
  request: MessageShape<Input>,
  projectId: string,
): JsonObject {
  const { accepted, rejected, violations } = store(request, projectId);
  if (violations.length === 0) return {};
  if (accepted === 0) throw new InvalidRequest(noun, violations);

  const errorMessage = `Rejected ${rejected} invalid ${noun}. ${firstProblem(violations)}`;
  return { partialSuccess: { [rejectedField]: String(rejected), errorMessage } };
}

function defineSignal<Input extends DescMessage>(signal: Signal<Input>) {
  return signal;
}

function firstProblem([first]: Violation[]) {
  return `First problem: ${first?.field}: ${first?.description}`;
}
