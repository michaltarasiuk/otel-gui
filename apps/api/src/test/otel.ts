import { OTLPTraceExporter as JsonExporter } from "@opentelemetry/exporter-trace-otlp-http";
import { OTLPTraceExporter as ProtobufExporter } from "@opentelemetry/exporter-trace-otlp-proto";
import { resourceFromAttributes } from "@opentelemetry/resources";
import {
  InMemorySpanExporter,
  SimpleSpanProcessor,
  TracerProvider,
} from "@opentelemetry/sdk-trace";
import type { ReadableSpan } from "@opentelemetry/sdk-trace";

export const EXPORTERS = { json: JsonExporter, protobuf: ProtobufExporter };

export function createSdk(service = "my-service") {
  const exporter = new InMemorySpanExporter();
  const provider = new TracerProvider({
    resource: resourceFromAttributes({ "service.name": service }),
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

export function exportSpans(format: keyof typeof EXPORTERS, url: string, spans: ReadableSpan[]) {
  const exporter = new EXPORTERS[format]({ url });
  return new Promise<void>((resolve, reject) => {
    exporter.export(spans, ({ error }) => (error ? reject(error) : resolve()));
  });
}
