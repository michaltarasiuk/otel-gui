import { ToggleGroup } from "@ui-sdk/react/toggle";
import { createFileRoute, Link } from "@tanstack/react-router";
import { LOOPBACK_HOST, OTLP_GRPC_DEFAULT_PORT, PROJECT_HEADER } from "@otel-gui/api/constants";
import { useQuery } from "@tanstack/react-query";
import { CodeBlock } from "../components/code-block.tsx";
import { Page } from "../components/page.tsx";
import { ToolbarToggle } from "../components/toolbar.tsx";
import { OTLP_ADDRESS } from "../lib/api.ts";
import { currentProject } from "../lib/projects.ts";
import { healthQuery } from "../lib/queries.ts";
import { LANGUAGES, mcpCommand, setupGuides } from "../lib/setup-guides.ts";
import type { Language } from "../lib/setup-guides.ts";

export const Route = createFileRoute("/setup")({
  validateSearch: ({ language }: Record<string, unknown>): { language?: Language } => ({
    language: LANGUAGES.find((known) => known === language),
  }),
  component: SetupPage,
});

function SetupPage() {
  const { language = "node" } = Route.useSearch();
  const navigate = Route.useNavigate();
  const { data: { grpcPort } = { grpcPort: OTLP_GRPC_DEFAULT_PORT } } = useQuery(healthQuery());
  const grpcAddress = `${LOOPBACK_HOST}:${grpcPort}`;
  const guides = setupGuides({ address: OTLP_ADDRESS, project: currentProject() });
  const { label, steps } = guides[language];

  return (
    <Page
      path={
        <>
          <span className="text-muted">/</span>
          <h1 className="font-semibold">Setup</h1>
        </>
      }
      status={
        <span>
          HTTP on {OTLP_ADDRESS}, gRPC on {grpcAddress}
        </span>
      }
    >
      <main className="min-h-0 flex-1 overflow-auto">
        <div className="mx-auto max-w-3xl px-4 pt-10 pb-16">
          <h2 className="text-sm font-semibold">Send data from your app</h2>
          <p className="mt-1 text-muted">
            otel-gui receives traces, logs and metrics over OTLP, the protocol of every
            OpenTelemetry SDK.
          </p>
          <ToggleGroup
            aria-label="Language"
            deselectable={false}
            value={[language]}
            onValueChange={([chosen]) =>
              void navigate({ search: { language: chosen }, replace: true })
            }
            className="my-4 flex gap-0.5"
          >
            {LANGUAGES.map((name) => (
              <ToolbarToggle key={name} value={name}>
                {guides[name].label}
              </ToolbarToggle>
            ))}
          </ToggleGroup>
          <ol className="space-y-5">
            {steps.map(({ title, code, language: codeLanguage, note }) => (
              <li key={title}>
                <h3 className="mb-1.5 font-medium">{title}</h3>
                <CodeBlock code={code} language={codeLanguage} label={`Copy the ${label} code`} />
                {note && <p className="mt-1.5 text-muted">{note}</p>}
              </li>
            ))}
          </ol>
          <h2 className="mt-10 text-sm font-semibold">Other ways to send</h2>
          <dl className="mt-1.5 grid grid-cols-[auto_1fr] gap-x-6 gap-y-1">
            <dt className="text-muted">OTLP over HTTP</dt>
            <dd className="font-mono text-small leading-5">http://{OTLP_ADDRESS}</dd>
            <dt className="text-muted">OTLP over gRPC</dt>
            <dd className="font-mono text-small leading-5">http://{grpcAddress}</dd>
          </dl>
          <h2 className="mt-10 text-sm font-semibold">Separate projects</h2>
          <p className="mt-1 mb-1.5 text-muted">
            Give each app its own project with a header. After the first data arrives, you can
            switch projects at the top of the page.
          </p>
          <CodeBlock
            code={`OTEL_EXPORTER_OTLP_HEADERS=${PROJECT_HEADER}=shop`}
            label="Copy the header"
          />
          <h2 className="mt-10 text-sm font-semibold">Let a coding agent read it</h2>
          <p className="mt-1 mb-1.5 text-muted">
            The MCP server gives an agent your traces, logs, errors, queries and metrics to read.
            Passwords, tokens and emails are hidden.
          </p>
          <CodeBlock code={mcpCommand(OTLP_ADDRESS, currentProject())} label="Copy the command" />
          <p className="mt-1.5 text-muted">
            This is for Claude Code. Other agents need the address http://{OTLP_ADDRESS}/mcp.
          </p>
          <p className="mt-10">
            <Link to="/" className="underline">
              Back to traces
            </Link>
          </p>
        </div>
      </main>
    </Page>
  );
}
