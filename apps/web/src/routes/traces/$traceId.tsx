import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Resizable, ResizableHandle, ResizablePanel } from "@ui-sdk/react/resizable";
import { useEffect, useState } from "react";
import { CopyButton, ICON_BUTTON_CLASS } from "../../components/icon-button.tsx";
import { Icon } from "../../components/icon.tsx";
import { Message, Page } from "../../components/page.tsx";
import { ServiceName } from "../../components/service-name.tsx";
import { SpanDetails } from "../../components/span-details.tsx";
import { TraceWaterfall, WaterfallSkeleton } from "../../components/trace-waterfall.tsx";
import { errorLabel } from "../../lib/attributes.ts";
import { criticalShares } from "../../lib/critical-path.ts";
import { formatDateTime, formatDuration, nanosToMillis } from "../../lib/format.ts";
import { traceQuery, tracesQuery } from "../../lib/queries.ts";
import type { TraceSummary } from "../../lib/queries.ts";
import { queryClient } from "../../lib/query-client.ts";
import type { SpanTree } from "../../lib/span-tree.ts";

interface TraceSearch {
  span?: string;
}

export const Route = createFileRoute("/traces/$traceId")({
  validateSearch: ({ span }: Record<string, unknown>): TraceSearch =>
    span === undefined ? {} : { span: String(span) },
  loader: ({ params }) => void queryClient.prefetchQuery(traceQuery(params.traceId)),
  component: TraceRoute,
});

function TraceRoute() {
  const { traceId } = Route.useParams();
  return <TracePage key={traceId} traceId={traceId} />;
}

function TracePage({ traceId }: { traceId: string }) {
  const { span: selected = null } = Route.useSearch();
  const navigate = Route.useNavigate();
  const { data: traces } = useQuery(tracesQuery);
  const { data: tree, isError, refetch } = useQuery(traceQuery(traceId));
  const [collapsed, setCollapsed] = useState<string[]>([]);

  const selectedNode = selected === null ? undefined : tree?.nodes.get(selected);
  const position = traces?.findIndex((trace) => trace.traceId === traceId) ?? -1;
  const summary = traces?.[position];
  const name = summary?.name ?? tree?.roots[0]?.label ?? "Trace";
  const startTime = tree?.roots[0]?.span.startTimeUnixNano ?? summary?.startTimeUnixNano;

  // Spans of one trace can arrive in several requests.
  const spanCount = summary?.spanCount;
  useEffect(() => {
    if (spanCount !== undefined) void refetch({ cancelRefetch: false });
  }, [spanCount, refetch]);

  function select(span: string | null) {
    void navigate({ search: span === null ? {} : { span }, replace: true });
  }

  return (
    <Page
      path={
        <>
          <Link to="/" className="text-muted hover:text-ink">
            Traces
          </Link>
          <span className="text-muted">/</span>
          <h1 className="truncate font-semibold">{name}</h1>
          <span className="flex min-w-0 items-center gap-0.5 font-mono text-small text-muted">
            <span className="truncate">{traceId}</span>
            <CopyButton text={traceId} label="Copy trace ID" />
          </span>
        </>
      }
      aside={
        <>
          {startTime && <span className="tabular-nums">{formatDateTime(startTime)}</span>}
          <nav aria-label="Other traces" className="flex">
            <TraceLink label="Newer trace" icon="chevronUp" trace={traces?.[position - 1]} />
            <TraceLink
              label="Older trace"
              icon="chevronDown"
              trace={position === -1 ? undefined : traces?.[position + 1]}
            />
          </nav>
        </>
      }
      status={<Status tree={tree} summary={summary} isError={isError} />}
    >
      <main className="min-h-0 flex-1">
        {tree ? (
          <Resizable autoSaveId="trace-details" className="h-full">
            <ResizablePanel id="waterfall" minSize="320px" className="min-w-0">
              <TraceWaterfall
                tree={tree}
                selected={selected}
                onSelect={select}
                collapsed={collapsed}
                onCollapsedChange={setCollapsed}
              />
            </ResizablePanel>
            {selectedNode && (
              <>
                <ResizableHandle
                  aria-label="Resize details"
                  className="w-px bg-line focus-visible:bg-focus data-dragging:bg-focus data-hovering:bg-focus"
                />
                <ResizablePanel
                  id="details"
                  defaultSize="392px"
                  minSize="280px"
                  className="min-w-0"
                >
                  <SpanDetails
                    key={selectedNode.value}
                    node={selectedNode}
                    onClose={() => select(null)}
                  />
                </ResizablePanel>
              </>
            )}
          </Resizable>
        ) : tree === null ? (
          <Message title="Trace not found">
            It may have been cleared, or its spans haven't arrived yet.
          </Message>
        ) : isError ? (
          <Message title="Can't reach the API">
            Start it with <code className="font-mono">pnpm dev</code>. This page keeps trying.
          </Message>
        ) : (
          <WaterfallSkeleton />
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
  return trace ? (
    <Link
      to="/traces/$traceId"
      params={{ traceId: trace.traceId }}
      aria-label={label}
      title={label}
      className={ICON_BUTTON_CLASS}
    >
      <Icon name={icon} />
    </Link>
  ) : (
    <span role="link" aria-disabled="true" aria-label={label} className={ICON_BUTTON_CLASS}>
      <Icon name={icon} />
    </span>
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
      {duration !== undefined && (
        <span className="text-ink tabular-nums">{formatDuration(duration)}</span>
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
  return (
    <span className="ml-auto flex flex-wrap items-center gap-x-4">
      <span title="Share of the time that decided how long the trace took">Critical path</span>
      {criticalShares(tree).map(({ service, share }) => (
        <span key={service} className="flex items-center gap-1.5">
          <ServiceName service={service} />
          <span className="text-ink tabular-nums">{Math.round(share * 100)}%</span>
        </span>
      ))}
    </span>
  );
}
