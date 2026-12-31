import { DEFAULT_PROJECT_ID, PROJECT_HEADER } from "@otel-gui/api/constants";
import dedent from "dedent";

const dedentAligned = dedent.withOptions({ alignValues: true });

interface SetupGuide {
  label: string;
  steps: SetupStep[];
}

export type CodeLanguage = "go" | "javascript";

interface SetupStep {
  title: string;
  code: string;
  language?: CodeLanguage;
  note?: string;
}

interface Receiver {
  address: string;
  project: string;
}

export const LANGUAGES = ["node", "python", "go", "java", "browser"] as const;

export type Language = (typeof LANGUAGES)[number];

export function setupGuides(receiver: Receiver): Record<Language, SetupGuide> {
  const endpoint = `http://${receiver.address}`;
  const exporterHeaders =
    receiver.project === DEFAULT_PROJECT_ID
      ? ""
      : `\nheaders: { "${PROJECT_HEADER}": "${receiver.project}" },`;
  return {
    node: {
      label: "Node",
      steps: [
        {
          title: "Install",
          code: "npm install @opentelemetry/api @opentelemetry/auto-instrumentations-node",
        },
        {
          title: "Run your app",
          code: environment(receiver, [
            "OTEL_TRACES_EXPORTER=otlp",
            "OTEL_METRICS_EXPORTER=otlp",
            "OTEL_LOGS_EXPORTER=otlp",
            "node --require @opentelemetry/auto-instrumentations-node/register app.js",
          ]),
          note: "Logs come from pino, winston and bunyan. If your app is an ES module, add --experimental-loader=@opentelemetry/instrumentation/hook.mjs before --require.",
        },
      ],
    },
    python: {
      label: "Python",
      steps: [
        {
          title: "Install",
          code: dedent`
            pip install opentelemetry-distro opentelemetry-exporter-otlp
            opentelemetry-bootstrap -a install
          `,
        },
        {
          title: "Run your app",
          code: environment(receiver, [
            "OTEL_EXPORTER_OTLP_PROTOCOL=http/protobuf",
            "opentelemetry-instrument python app.py",
          ]),
        },
      ],
    },
    go: {
      label: "Go",
      steps: [
        {
          title: "Install",
          code: [
            "go get go.opentelemetry.io/otel/sdk",
            "go.opentelemetry.io/contrib/exporters/autoexport",
            "go.opentelemetry.io/contrib/instrumentation/net/http/otelhttp",
          ].join(" \\\n  "),
        },
        {
          title: "Start tracing in main and wrap your handler",
          language: "go",
          code: dedent`
            exporter, err := autoexport.NewSpanExporter(ctx)
            if err != nil {
            	log.Fatal(err)
            }
            provider := trace.NewTracerProvider(trace.WithBatcher(exporter))
            defer provider.Shutdown(ctx)
            otel.SetTracerProvider(provider)

            handler := otelhttp.NewHandler(mux, "server")
          `,
          note: "trace is go.opentelemetry.io/otel/sdk/trace.",
        },
        { title: "Run your app", code: environment(receiver, ["go run ."]) },
      ],
    },
    java: {
      label: "Java",
      steps: [
        {
          title: "Download the agent",
          code: "curl -LO https://github.com/open-telemetry/opentelemetry-java-instrumentation/releases/latest/download/opentelemetry-javaagent.jar",
        },
        {
          title: "Run your app",
          code: environment(receiver, ["java -javaagent:opentelemetry-javaagent.jar -jar app.jar"]),
        },
      ],
    },
    browser: {
      label: "Browser",
      steps: [
        {
          title: "Install",
          code: [
            "npm install @opentelemetry/api",
            "@opentelemetry/sdk-trace",
            "@opentelemetry/resources",
            "@opentelemetry/exporter-trace-otlp-http",
            "@opentelemetry/instrumentation",
            "@opentelemetry/instrumentation-document-load",
            "@opentelemetry/instrumentation-fetch",
          ].join(" \\\n  "),
        },
        {
          title: "Run this before the rest of your code",
          language: "javascript",
          code: dedentAligned`
            import { trace } from "@opentelemetry/api";
            import { OTLPTraceExporter } from "@opentelemetry/exporter-trace-otlp-http";
            import { registerInstrumentations } from "@opentelemetry/instrumentation";
            import { DocumentLoadInstrumentation } from "@opentelemetry/instrumentation-document-load";
            import { FetchInstrumentation } from "@opentelemetry/instrumentation-fetch";
            import { resourceFromAttributes } from "@opentelemetry/resources";
            import { BatchSpanProcessor, TracerProvider } from "@opentelemetry/sdk-trace";

            const exporter = new OTLPTraceExporter({
              url: "${endpoint}/v1/traces",${exporterHeaders}
            });
            trace.setGlobalTracerProvider(
              new TracerProvider({
                resource: resourceFromAttributes({ "service.name": "my-page" }),
                spanProcessors: [new BatchSpanProcessor({ exporter })],
              }),
            );
            registerInstrumentations({
              instrumentations: [new DocumentLoadInstrumentation(), new FetchInstrumentation()],
            });
          `,
          note: "Works from pages on localhost. For other addresses, start otel-gui with ALLOWED_ORIGINS=https://dev.example.com.",
        },
      ],
    },
  };
}

function environment({ address, project }: Receiver, rest: string[]) {
  const headers = projectHeaders(project);
  return [
    "OTEL_SERVICE_NAME=my-service",
    `OTEL_EXPORTER_OTLP_ENDPOINT=http://${address}`,
    ...(headers === null ? [] : [`OTEL_EXPORTER_OTLP_HEADERS=${headers}`]),
    ...rest,
  ].join(" \\\n  ");
}

function projectHeaders(project: string) {
  return project === DEFAULT_PROJECT_ID ? null : `${PROJECT_HEADER}=${project}`;
}

export function mcpCommand(address: string, project: string) {
  const header = project === DEFAULT_PROJECT_ID ? "" : ` --header "${PROJECT_HEADER}: ${project}"`;
  return `claude mcp add --transport http otel-gui http://${address}/mcp${header}`;
}
