import { Link } from "@tanstack/react-router";
import { Arc } from "loading-dev";
import type { ReactNode } from "react";
import { otlpAddress } from "#/lib/api.ts";
import { cn } from "#/lib/cn.ts";
import { CommandMenu } from "./command-menu.tsx";
import { ProjectSwitch } from "./project-switch.tsx";
import { ShortcutsHelp } from "./shortcuts-help.tsx";
import { SteadyText } from "./steady-text.tsx";

const SECTIONS = [
  { name: "traces", label: "Traces", to: "/" },
  { name: "logs", label: "Logs", to: "/logs" },
  { name: "metrics", label: "Metrics", to: "/metrics" },
  { name: "errors", label: "Errors", to: "/errors" },
  { name: "queries", label: "Queries", to: "/queries" },
  { name: "services", label: "Services", to: "/services" },
] as const;

type Section = (typeof SECTIONS)[number]["name"];

interface PageProps {
  section?: Section;
  path: ReactNode;
  aside?: ReactNode;
  status: ReactNode;
  children: ReactNode;
}

export function Page({ section, path, aside, status, children }: PageProps) {
  return (
    <div className="flex h-dvh flex-col bg-paper text-ui text-ink">
      <header className="flex min-h-10.5 shrink-0 flex-wrap items-center gap-x-2.5 gap-y-1 border-b border-line bg-chrome px-3 py-1">
        <Link to="/" className="font-mono font-semibold tracking-tight">
          otel<span className="font-normal text-muted">-gui</span>
        </Link>
        <ProjectSwitch />
        <span className="h-4 w-px bg-line" />
        <nav aria-label="Main" className="flex gap-0.5">
          {SECTIONS.map(({ name, label, to }) => (
            <Link
              key={name}
              to={to}
              aria-current={name === section ? "page" : undefined}
              className="rounded-md px-2 py-1 text-muted hover:text-ink aria-[current=page]:bg-selected aria-[current=page]:font-medium aria-[current=page]:text-ink"
            >
              <SteadyText>{label}</SteadyText>
            </Link>
          ))}
        </nav>
        {path}
        <div className="ms-auto flex items-center gap-3 text-muted">
          {aside}
          <CommandMenu />
          <ShortcutsHelp />
        </div>
      </header>
      {children}
      <footer className="flex min-h-6.5 shrink-0 flex-wrap items-center gap-x-4 gap-y-0.5 border-t border-line bg-chrome px-3 py-0.5 text-small text-muted">
        {status}
      </footer>
    </div>
  );
}

export function ReceiverAddress() {
  return (
    <Link to="/setup" title="How to send data from your app" className="hover:text-ink">
      Receiving on <span className="font-mono text-small">{otlpAddress}</span>
    </Link>
  );
}

export function Message({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="mx-auto max-w-2xl px-4 pt-24 text-muted">
      <h2 className="mb-1 text-sm font-semibold text-ink">{title}</h2>
      {children}
    </div>
  );
}

export function Unreachable() {
  return (
    <Message title="Can't reach the API">
      Start otel-gui again with <code className="font-mono">pnpm start</code>. This page keeps
      trying.
    </Message>
  );
}

interface LoadingProps {
  label: string;
  className: string;
}

export function Loading({ label, className }: LoadingProps) {
  return (
    <div role="status" className={cn("flex items-center justify-center text-muted", className)}>
      <Arc size={24} />
      <span className="sr-only">{label}</span>
    </div>
  );
}

export function SetupLink() {
  return (
    <Link to="/setup" className="underline">
      How to send data from your app
    </Link>
  );
}

interface ListStatusProps {
  count?: number;
  noun: string;
  plural?: string;
  isError: boolean;
  children?: ReactNode;
}

export function ListStatus({
  count,
  noun,
  plural = `${noun}s`,
  isError,
  children,
}: ListStatusProps) {
  return (
    <>
      {count === undefined ? (
        !isError && <span className="appear-late">Loading {plural}</span>
      ) : (
        <span>
          <span className="text-ink">{count}</span> {count === 1 ? noun : plural}
        </span>
      )}
      {isError && <span className="text-error-ink">Can't reach the API, retrying</span>}
      {children}
    </>
  );
}
