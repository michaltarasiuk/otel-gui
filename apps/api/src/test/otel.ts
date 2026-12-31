import { OTLPLogExporter as JsonLogExporter } from "@opentelemetry/exporter-logs-otlp-http";
import { OTLPLogExporter as ProtobufLogExporter } from "@opentelemetry/exporter-logs-otlp-proto";
import { OTLPMetricExporter as JsonMetricExporter } from "@opentelemetry/exporter-metrics-otlp-http";
import { OTLPMetricExporter as ProtobufMetricExporter } from "@opentelemetry/exporter-metrics-otlp-proto";
import { OTLPTraceExporter as JsonExporter } from "@opentelemetry/exporter-trace-otlp-http";
import { OTLPTraceExporter as ProtobufExporter } from "@opentelemetry/exporter-trace-otlp-proto";
import { resourceFromAttributes } from "@opentelemetry/resources";
import {
  InMemoryLogRecordExporter,
  LoggerProvider,
  SimpleLogRecordProcessor,
} from "@opentelemetry/sdk-logs";
import type { ReadableLogRecord } from "@opentelemetry/sdk-logs";
import { MeterProvider, PeriodicExportingMetricReader } from "@opentelemetry/sdk-metrics";
import {
  InMemorySpanExporter,
  SimpleSpanProcessor,
  TracerProvider,
} from "@opentelemetry/sdk-trace";
import type { ReadableSpan } from "@opentelemetry/sdk-trace";

const EXPORTERS = { json: JsonExporter, protobuf: ProtobufExporter };
const METRIC_EXPORTERS = { json: JsonMetricExporter, protobuf: ProtobufMetricExporter };
const LOG_EXPORTERS = { json: JsonLogExporter, protobuf: ProtobufLogExporter };

export function createSdk(service = "my-service", version?: string) {
  const exporter = new InMemorySpanExporter();
  const provider = new TracerProvider({
    resource: resourceFromAttributes({ "service.name": service, "service.version": version }),
    spanProcessors: [new SimpleSpanProcessor({ exporter })],
  });

  return {
    tracer: provider.getTracer("test"),
    async finishedSpans() {
      await provider.forceFlush();
      return [...exporter.getFinishedSpans()];
    },
  };
}

export function createLogSdk(service = "my-service") {
  const exporter = new InMemoryLogRecordExporter();
  const provider = new LoggerProvider({
    resource: resourceFromAttributes({ "service.name": service }),
    processors: [new SimpleLogRecordProcessor({ exporter })],
  });

  return {
    logger: provider.getLogger("test"),
    async finishedLogs() {
      await provider.forceFlush();
      return [...exporter.getFinishedLogRecords()];
    },
  };
}

export function createMetricSdk(format: keyof typeof METRIC_EXPORTERS, url: string) {
  const provider = new MeterProvider({
    resource: resourceFromAttributes({ "service.name": "my-service" }),
    readers: [
      new PeriodicExportingMetricReader({ exporter: new METRIC_EXPORTERS[format]({ url }) }),
    ],
  });
  return { provider, meter: provider.getMeter("test"), send: () => provider.shutdown() };
}

export function exportLogs(
  format: keyof typeof LOG_EXPORTERS,
  url: string,
  logs: ReadableLogRecord[],
) {
  const exporter = new LOG_EXPORTERS[format]({ url });
  return new Promise<void>((resolve, reject) => {
    exporter.export(logs, ({ error }) => (error ? reject(error) : resolve()));
  });
}

export function exportSpans(
  format: keyof typeof EXPORTERS,
  url: string,
  spans: ReadableSpan[],
  headers: Record<string, string> = {},
) {
  const exporter = new EXPORTERS[format]({ url, headers });
  return new Promise<void>((resolve, reject) => {
    exporter.export(spans, ({ error }) => (error ? reject(error) : resolve()));
  });
}
