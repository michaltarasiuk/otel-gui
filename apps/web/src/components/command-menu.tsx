import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandGroupLabel,
  CommandInput,
  CommandItem,
  CommandList,
} from "@ui-sdk/react/command";
import {
  Dialog,
  DialogBackdrop,
  DialogContent,
  DialogTitle,
  DialogTrigger,
} from "@ui-sdk/react/dialog";
import { Arc } from "loading-dev";
import { useState } from "react";
import type { ReactNode } from "react";
import { formatDuration, formatName, formatRecentTime, nanosToMillis } from "../lib/format.ts";
import { currentProject, openProject } from "../lib/projects.ts";
import { NO_FILTERS } from "../lib/trace-filters.ts";
import { logsQuery, metricsQuery, projectsQuery, tracesQuery } from "../lib/queries.ts";
import { useSettled } from "../lib/settled.ts";
import { Icon } from "./icon.tsx";
import { LogLevel } from "./log-level.tsx";
import { ServiceName } from "./service-name.tsx";

const MAX_RESULTS = 6;
const PAGES = [
  { label: "Traces", to: "/" },
  { label: "Logs", to: "/logs" },
  { label: "Metrics", to: "/metrics" },
  { label: "Errors", to: "/errors" },
  { label: "Queries", to: "/queries" },
  { label: "Services", to: "/services" },
  { label: "Setup", to: "/setup" },
] as const;

export function CommandMenu() {
  const [open, setOpen] = useState(false);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        shortcut="mod+k"
        aria-label="Search everything"
        title="Search everything (Ctrl or ⌘ K)"
        className="flex size-6.5 items-center justify-center rounded-md hover:bg-ink/6 hover:text-ink"
      >
        <Icon name="find" />
      </DialogTrigger>
      <DialogBackdrop className="fixed inset-0 bg-black/30" />
      <DialogContent className="fixed inset-x-0 top-24 mx-auto h-fit w-xl max-w-full smooth-corners rounded-3xl border border-line bg-paper text-ui text-ink shadow-lg">
        <DialogTitle className="sr-only">Search everything</DialogTitle>
        <Menu onClose={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}

function Menu({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const typed = query.trim();
  const searched = useSettled(typed);
  const options = { enabled: searched !== "", refetchInterval: false } as const;
  const traceSearch = useQuery({
    ...tracesQuery({ query: searched }, MAX_RESULTS),
    ...options,
  });
  const logSearch = useQuery({
    ...logsQuery({ query: searched }, MAX_RESULTS),
    ...options,
  });
  const { data: metricList } = useQuery({ ...metricsQuery(), refetchInterval: false });
  const { data: projectList } = useQuery(projectsQuery());

  const pages = PAGES.filter(({ label }) => matches(label));
  const projects = (projectList ?? []).filter(
    (project) => project !== currentProject() && matches(`project ${project}`),
  );
  const isSearching = typed !== "";
  const traces = isSearching ? (traceSearch.data?.traces ?? []) : [];
  const logs = isSearching ? (logSearch.data?.logs ?? []) : [];
  const metrics = isSearching
    ? (metricList ?? []).filter(({ name }) => matches(name)).slice(0, MAX_RESULTS)
    : [];
  const isLoading =
    isSearching && (typed !== searched || traceSearch.isFetching || logSearch.isFetching);
  const isError = traceSearch.isError || logSearch.isError;

  function matches(text: string) {
    return text.toLowerCase().includes(typed.toLowerCase());
  }

  function run(action: () => unknown) {
    onClose();
    void action();
  }

  return (
    <Command filter={false} query={query} onQueryChange={setQuery}>
      <div className="flex h-11 items-center gap-2 border-b border-line px-4 text-muted">
        {isLoading ? <Arc size={16} /> : <Icon name="find" />}
        <CommandInput
          autoFocus
          aria-label="Search everything"
          placeholder="Find a page, trace, log or metric"
          className="min-w-0 flex-1 bg-transparent text-sm text-ink outline-none"
        />
      </div>
      <CommandEmpty>
        <p className="px-4 py-3 text-muted">
          {isLoading ? "Searching" : isError ? "Can't reach the API." : `Nothing matches ${typed}.`}
        </p>
      </CommandEmpty>
      <CommandList className="max-h-96 overflow-auto p-1.5 empty:hidden">
        <Group label="Go to" isShown={pages.length > 0}>
          {pages.map(({ label, to }) => (
            <Item key={to} value={to} label={label} onSelect={() => run(() => navigate({ to }))} />
          ))}
        </Group>
        <Group label="Traces" isShown={traces.length > 0}>
          {traces.map(({ traceId, name, service, durationNano, startTimeUnixNano, errorCount }) => (
            <Item
              key={traceId}
              value={`trace ${traceId}`}
              label={formatName(name)}
              onSelect={() => run(() => navigate({ to: "/traces/$traceId", params: { traceId } }))}
            >
              <ServiceName service={service} />
              {errorCount > 0 && <span className="text-error-ink">failed</span>}
              <span className="ms-auto">{formatDuration(nanosToMillis(durationNano))}</span>
              <span>{formatRecentTime(startTimeUnixNano)}</span>
            </Item>
          ))}
          {traces.length === MAX_RESULTS && (
            <Item
              value="all traces"
              label="All matching traces"
              onSelect={() =>
                run(() => navigate({ to: "/", search: { ...NO_FILTERS, query: typed } }))
              }
            />
          )}
        </Group>
        <Group label="Logs" isShown={logs.length > 0}>
          {logs.map(({ id, body, eventName, severity, timeUnixNano, traceId, spanId }) => (
            <Item
              key={id}
              value={`log ${id}`}
              label={body || eventName}
              onSelect={() =>
                run(() =>
                  traceId === null
                    ? navigate({ to: "/logs", search: { query: typed } })
                    : navigate({
                        to: "/traces/$traceId",
                        params: { traceId },
                        search: { span: spanId ?? undefined },
                      }),
                )
              }
            >
              <span className="ms-auto">
                <LogLevel severity={severity} />
              </span>
              <span>{formatRecentTime(timeUnixNano)}</span>
            </Item>
          ))}
          {logs.length === MAX_RESULTS && (
            <Item
              value="all logs"
              label="All matching logs"
              onSelect={() => run(() => navigate({ to: "/logs", search: { query: typed } }))}
            />
          )}
        </Group>
        <Group label="Metrics" isShown={metrics.length > 0}>
          {metrics.map(({ name, kind }) => (
            <Item
              key={`${name} ${kind}`}
              value={`metric ${name} ${kind}`}
              label={name}
              onSelect={() => run(() => navigate({ to: "/metrics", search: { name, kind } }))}
            >
              <span className="ms-auto">{kind}</span>
            </Item>
          ))}
        </Group>
        <Group label="Switch project" isShown={projects.length > 0}>
          {projects.map((project) => (
            <Item
              key={project}
              value={`project ${project}`}
              label={project}
              onSelect={() => run(() => openProject(project))}
            />
          ))}
        </Group>
      </CommandList>
    </Command>
  );
}

interface GroupProps {
  label: string;
  isShown: boolean;
  children: ReactNode;
}

function Group({ label, isShown, children }: GroupProps) {
  return (
    isShown && (
      <CommandGroup>
        <CommandGroupLabel className="px-2.5 pt-2 pb-1 text-small text-muted">
          {label}
        </CommandGroupLabel>
        {children}
      </CommandGroup>
    )
  );
}

interface ItemProps {
  value: string;
  label: string;
  onSelect: () => void;
  children?: ReactNode;
}

function Item({ value, label, onSelect, children }: ItemProps) {
  return (
    <CommandItem
      value={value}
      label={label}
      onSelect={onSelect}
      className="flex h-8 cursor-default items-center gap-3 rounded-lg px-2.5 whitespace-nowrap text-muted tabular-nums data-highlighted:bg-selected"
    >
      <span className="truncate text-ink">{label}</span>
      {children}
    </CommandItem>
  );
}
