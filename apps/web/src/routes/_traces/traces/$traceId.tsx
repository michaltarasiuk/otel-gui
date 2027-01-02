import { noop, useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect } from "react";
import { SkeletonBox } from "skullet/react";
import { CopyButton } from "#/components/icon-button.tsx";
import { Icon } from "#/components/icon.tsx";
import { Message, Page, Unreachable } from "#/components/page.tsx";
import { PinTrace } from "#/components/pin-trace.tsx";
import { SaveTrace } from "#/components/save-trace.tsx";
import { ServiceName } from "#/components/service-name.tsx";
import { TracePicker } from "#/components/trace-picker.tsx";
import { TraceSkeleton } from "#/components/trace-skeleton.tsx";
import { TraceView } from "#/components/trace-view.tsx";
import { TRACE_VIEWS } from "#/components/trace-toolbar.tsx";
import type { TraceViewName } from "#/components/trace-toolbar.tsx";
import { errorLabel } from "#/lib/attributes.ts";
import { criticalShares } from "#/lib/critical-path.ts";
import { formatDateTime, formatDuration, formatName, nanosToMillis } from "#/lib/format.ts";
import {
  separatedTracesQuery,
  spanCountQuery,
  traceLogsQuery,
  traceQuery,
  tracesQuery,
} from "#/lib/queries.ts";
import type { TraceSummary } from "#/lib/queries.ts";
import { useQueryState } from "#/lib/query-state.ts";
import { queryClient } from "#/lib/query-client.ts";
import { useShortcuts } from "#/lib/shortcuts.ts";
import { buildSpanTree } from "#/lib/span-tree.ts";
import type { SpanTree } from "#/lib/span-tree.ts";

const MAX_SHARES = 5;

interface TraceSearch {
  span?: string;
  view?: TraceViewName;
}

export const Route = createFileRoute("/_traces/traces/$traceId")({
  validateSearch: ({ span, view }: Record<string, unknown>) => {
    const search: TraceSearch = {};
    if (span !== undefined) search.span = String(span);
    const known = TRACE_VIEWS.find((name) => name === view);
    if (known) search.view = known;
    return search;
  },
  loader: ({ params }) => void queryClient.query(traceQuery(params.traceId)).catch(noop),
  component: TraceRoute,
});

function TraceRoute() {
  const { traceId } = Route.useParams();
  return <TracePage key={traceId} traceId={traceId} />;
}

function TracePage({ traceId }: { traceId: string }) {
  const { span: selected = null, view, ...filters } = Route.useSearch();
  const navigate = Route.useNavigate();
  const { data: list } = useQuery(tracesQuery(filters));
  const {
    data: loaded,
    isError,
    isFetchedAfterMount,
    refetch,
  } = useQueryState(traceQuery(traceId));

  const traces = list?.traces;
  const position = traces?.findIndex((trace) => trace.traceId === traceId) ?? -1;
  const summary = traces?.[position];
  const isOutdated = !isFetchedAfterMount && loaded && summary && loaded.length < summary.spanCount;
  const spans = isOutdated ? undefined : loaded;
  const tree = spans && buildSpanTree(spans);
  const isLoading = tree === undefined && !isError;
  const previous = traces?.[position - 1];
  const next = position === -1 ? undefined : traces?.[position + 1];
  const name = (summary && formatName(summary.name)) ?? tree?.roots[0]?.label ?? "Trace";
  const startTime = tree?.roots[0]?.span.startTimeUnixNano ?? summary?.startTimeUnixNano;

  const { data: logs } = useQuery(traceLogsQuery(traceId));
  const { data: separated } = useQuery(separatedTracesQuery(traceId));
  const { data: spanCount } = useQuery(spanCountQuery(traceId));
  useEffect(() => {
    if (spanCount !== undefined) void refetch({ cancelRefetch: false });
  }, [spanCount, refetch]);

  function select(span: string | null) {
    void navigate({ search: { view, ...(span !== null && { span }) }, replace: true });
  }

  function changeView(changed: TraceViewName) {
    void navigate({
      search: (current) => ({ ...current, view: changed === "waterfall" ? undefined : changed }),
      replace: true,
    });
  }

  function open(trace: TraceSummary | undefined) {
    if (trace)
      void navigate({
        to: "/traces/$traceId",
        params: { traceId: trace.traceId },
        search: { view },
      });
  }

  useShortcuts({ "[": () => open(previous), "]": () => open(next) });

  return (
    <Page
      section="traces"
      path={
        <>
          <span className="text-muted">/</span>
          <h1 className="truncate font-semibold">{name}</h1>
          <span className="flex max-w-max min-w-0 grow basis-24 items-center gap-0.5 font-mono text-small text-muted">
            <span className="truncate" title={traceId}>
              {traceId}
            </span>
            <CopyButton text={traceId} label="Copy trace ID" />
          </span>
        </>
      }
      aside={
        <>
          {startTime ? (
            <span className="tabular-nums">{formatDateTime(startTime)}</span>
          ) : (
            isLoading && <SkeletonBox width={138} height={9} />
          )}
          <TracePicker label="Compare" traceId={traceId} name={name} />
          {spans && <PinTrace traceId={traceId} />}
          {spans &&
            (logs ? (
              <SaveTrace name={name} trace={{ spans, logs }} />
            ) : (
              <span className="size-6.5" />
            ))}
          {isLoading && <SkeletonBox width={64} height={9} />}
          <nav aria-label="Other traces" className="flex">
            <TraceLink label="Previous trace in the list" icon="chevronUp" trace={previous} />
            <TraceLink label="Next trace in the list" icon="chevronDown" trace={next} />
          </nav>
        </>
      }
      status={<Status tree={tree} summary={summary} isError={isError} />}
    >
      <main className="min-h-0 flex-1">
        {tree ? (
          <TraceView
            tree={tree}
            separated={separated}
            selected={selected}
            onSelect={select}
            view={view ?? "waterfall"}
            onViewChange={changeView}
          />
        ) : tree === null ? (
          <Message title="Trace not found">
            It may have been cleared, or its spans haven't arrived yet.
          </Message>
        ) : isError ? (
          <Unreachable />
        ) : (
          <TraceSkeleton view={view ?? "waterfall"} hasDetails={selected !== null} />
        )}
      </main>
    </Page>
  );
}

interface TraceLinkProps {
  label: string;
  icon: "chevronUp" | "chevronDown";
  trace?: TraceSummary;
}

function TraceLink({ label, icon, trace }: TraceLinkProps) {
  const { traceId } = Route.useParams();
  return (
    <Link
      to="/traces/$traceId"
      params={{ traceId: trace?.traceId ?? traceId }}
      disabled={!trace}
      aria-label={label}
      title={label}
      className="flex size-6.5 shrink-0 items-center justify-center rounded-md text-muted hover:bg-hover hover:text-ink aria-disabled:pointer-events-none aria-disabled:opacity-40"
    >
      <Icon name={icon} />
    </Link>
  );
}

interface StatusProps {
  tree?: SpanTree | null;
  summary?: TraceSummary;
  isError: boolean;
}

function Status({ tree, summary, isError }: StatusProps) {
  const spans = [...(tree?.nodes.values() ?? [])].map(({ span }) => span);
  const spanCount = tree ? spans.length : summary?.spanCount;
  const errorCount = tree ? spans.filter(errorLabel).length : (summary?.errorCount ?? 0);
  const duration = tree?.duration ?? (summary && nanosToMillis(summary.durationNano));

  return (
    <>
      {tree === undefined && !summary && !isError && (
        <span className="appear-late">Loading the trace</span>
      )}
      {duration !== undefined && (
        <span>
          <span className="text-ink tabular-nums">{formatDuration(duration)}</span> total
        </span>
      )}
      {spanCount !== undefined && (
        <span>
          <span className="text-ink">{spanCount}</span> {spanCount === 1 ? "span" : "spans"}
        </span>
      )}
      {errorCount > 0 && (
        <span className="text-error-ink">
          {errorCount} {errorCount === 1 ? "error" : "errors"}
        </span>
      )}
      {tree && <CriticalShares tree={tree} />}
      {isError && tree && <span className="text-error-ink">Can't reach the API, retrying</span>}
    </>
  );
}

function CriticalShares({ tree }: { tree: SpanTree }) {
  const shares = criticalShares(tree)
    .map(({ service, share }) => ({ service, percent: Math.round(share * 100) }))
    .filter(({ percent }) => percent > 0);
  const shown = shares.slice(0, shares.length > MAX_SHARES ? MAX_SHARES - 1 : MAX_SHARES);
  const others = 100 - shown.reduce((sum, { percent }) => sum + percent, 0);
  return (
    <span className="ms-auto flex flex-wrap items-center gap-x-4">
      <span title="Share of the time that decided how long the trace took">Critical path</span>
      {shown.map(({ service, percent }) => (
        <span key={service} className="flex items-center gap-1.5">
          <ServiceName service={service} />
          <span className="text-ink tabular-nums">{percent}%</span>
        </span>
      ))}
      {shares.length > shown.length && (
        <span>
          {shares.length - shown.length} others{" "}
          <span className="text-ink tabular-nums">{Math.max(others, 0)}%</span>
        </span>
      )}
    </span>
  );
}
