import { createFileRoute, Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { SkeletonBox } from "skullet/react";
import { DataTable, SkeletonCell, SkeletonRows } from "#/components/data-table.tsx";
import { Message, Page, ReceiverAddress, Unreachable } from "#/components/page.tsx";
import { ServiceName } from "#/components/service-name.tsx";
import { TracePicker } from "#/components/trace-picker.tsx";
import { errorLabel } from "#/lib/attributes.ts";
import { cn } from "#/lib/cn.ts";
import { compareOperations } from "#/lib/compare.ts";
import type { OperationChange } from "#/lib/compare.ts";
import { formatDateTime, formatDuration } from "#/lib/format.ts";
import type { Operation } from "#/lib/operations.ts";
import { traceQuery } from "#/lib/queries.ts";
import { useQueryState } from "#/lib/query-state.ts";
import { buildSpanTree } from "#/lib/span-tree.ts";
import type { SpanTree } from "#/lib/span-tree.ts";

export const Route = createFileRoute("/compare")({
  validateSearch: ({ first, second }: Record<string, unknown>) => ({
    first: String(first ?? ""),
    second: String(second ?? ""),
  }),
  component: ComparePage,
});

const SKELETON_WIDTHS = [110, 80, 130, 95, 70, 120, 85, 105, 75, 125, 90, 115, 100, 65];

function ComparePage() {
  const { first, second } = Route.useSearch();
  const firstTrace = useTree(first);
  const secondTrace = useTree(second);
  const name = firstTrace.tree?.roots[0]?.label ?? "Trace";

  return (
    <Page
      section="traces"
      path={
        <>
          <span className="text-muted">/</span>
          <h1 className="truncate font-semibold">Compare {name}</h1>
        </>
      }
      aside={
        firstTrace.tree ? (
          <>
            <Link
              to="/compare"
              search={{ first: second, second: first }}
              className="rounded-md px-2 py-1 hover:bg-hover hover:text-ink"
            >
              Swap
            </Link>
            <TracePicker label="Choose another" traceId={first} name={name} />
          </>
        ) : (
          <ReceiverAddress />
        )
      }
      status={<span>Self time is the time a span spent outside its child spans</span>}
    >
      <main className="min-h-0 flex-1 overflow-auto">
        {firstTrace.tree && secondTrace.tree ? (
          <Comparison first={firstTrace.tree} second={secondTrace.tree} />
        ) : first === "" || second === "" ? (
          <Message title="Choose two traces">
            Open a trace, click Compare and pick another trace of the same operation.
          </Message>
        ) : firstTrace.tree === null || secondTrace.tree === null ? (
          <Message title="Trace not found">
            One of these traces isn't stored any more. Open a trace and compare it with another one.
          </Message>
        ) : firstTrace.isError || secondTrace.isError ? (
          <Unreachable />
        ) : (
          <ComparisonSkeleton />
        )}
      </main>
    </Page>
  );
}

function useTree(traceId: string) {
  const { data: spans, isError } = useQueryState({
    ...traceQuery(traceId),
    enabled: traceId !== "",
  });
  const tree = spans && buildSpanTree(spans);
  return { tree, isError };
}

function Comparison({ first, second }: { first: SpanTree; second: SpanTree }) {
  const changes = compareOperations(first, second);
  const largest = Math.max(...changes.map(({ change }) => Math.abs(change)));
  const longest = Math.max(first.duration, second.duration);

  return (
    <>
      <div className="border-b border-line px-3.5 py-3">
        <TraceBar label="First" tree={first} longest={longest} />
        <TraceBar label="Second" tree={second} longest={longest} />
        <p className="mt-2">
          <Verdict change={second.duration - first.duration} total={first.duration} />
        </p>
      </div>
      <ChangeTable>
        <tbody>
          {changes.map((change) => (
            <ChangeRow key={change.id} operation={change} largest={largest} />
          ))}
        </tbody>
      </ChangeTable>
    </>
  );
}

function ChangeTable({ children }: { children: ReactNode }) {
  return (
    <DataTable className="min-w-200">
      <thead>
        <tr>
          <th>Operation</th>
          <th className="w-32">Service</th>
          <th className="w-28 text-end">Calls</th>
          <th className="w-28 text-end">Self, first</th>
          <th className="w-28 text-end">Self, second</th>
          <th className="w-72 text-center">Difference</th>
        </tr>
      </thead>
      {children}
    </DataTable>
  );
}

function ComparisonSkeleton() {
  return (
    <>
      <div aria-hidden="true" className="appear-late border-b border-line px-3.5 py-3">
        <TraceBarSkeleton width="100%" />
        <TraceBarSkeleton width="70%" />
        <div className="mt-2 flex h-4.5 items-center">
          <SkeletonBox width={210} height={9} />
        </div>
      </div>
      <ChangeTable>
        <SkeletonRows widths={SKELETON_WIDTHS}>
          {(width) => (
            <>
              <SkeletonCell width={width} />
              <SkeletonCell width={54} />
              <SkeletonCell width={14} isNumeric />
              <SkeletonCell width={44} isNumeric />
              <SkeletonCell width={44} isNumeric />
              <SkeletonCell width={120} className="*:mx-auto" />
            </>
          )}
        </SkeletonRows>
      </ChangeTable>
    </>
  );
}

function TraceBarSkeleton({ width }: { width: string }) {
  return (
    <div className="flex h-7 items-center gap-3">
      <span className="w-14 shrink-0">
        <SkeletonBox width={36} height={9} />
      </span>
      <span className="w-40 shrink-0">
        <SkeletonBox width={138} height={9} />
      </span>
      <span className="min-w-20 flex-1">
        <SkeletonBox width={width} height={12} />
      </span>
      <span className="w-20 shrink-0">
        <SkeletonBox width={44} height={9} className="ms-auto" />
      </span>
      <span className="w-20 shrink-0">
        <SkeletonBox width={44} height={9} className="ms-auto" />
      </span>
      <span className="w-16 shrink-0">
        <SkeletonBox width={44} height={9} className="ms-auto" />
      </span>
    </div>
  );
}

interface TraceBarProps {
  label: string;
  tree: SpanTree;
  longest: number;
}

function TraceBar({ label, tree, longest }: TraceBarProps) {
  const spans = [...tree.nodes.values()].map(({ span }) => span);
  const errorCount = spans.filter(errorLabel).length;
  const [root] = tree.roots;
  if (!root) return null;

  return (
    <div className="flex h-7 items-center gap-3 tabular-nums">
      <Link
        to="/traces/$traceId"
        params={{ traceId: root.span.traceId }}
        className="w-14 shrink-0 underline"
      >
        {label}
      </Link>
      <span className="w-40 shrink-0 text-muted">
        {formatDateTime(root.span.startTimeUnixNano)}
      </span>
      <span className="min-w-20 flex-1">
        <span
          className="block h-3 min-w-0.5 rounded-xs bg-field"
          style={{ width: `${longest === 0 ? 0 : (tree.duration / longest) * 100}%` }}
        />
      </span>
      <span className="w-20 shrink-0 text-end font-medium">{formatDuration(tree.duration)}</span>
      <span className="w-20 shrink-0 text-end text-muted">
        {spans.length} {spans.length === 1 ? "span" : "spans"}
      </span>
      <span
        className={cn("w-16 shrink-0 text-end", errorCount > 0 ? "text-error-ink" : "text-muted")}
      >
        {errorCount} {errorCount === 1 ? "error" : "errors"}
      </span>
    </div>
  );
}

function Verdict({ change, total }: { change: number; total: number }) {
  if (change === 0) return "Both took the same time.";

  const percent = total === 0 ? null : Math.round((Math.abs(change) / total) * 100);
  return (
    <>
      The second took{" "}
      <span className={cn("font-medium", change > 0 ? "text-error-ink" : "text-green")}>
        {formatDuration(Math.abs(change))} {change > 0 ? "longer" : "less"}
      </span>
      {percent !== null && ` (${percent}%)`}.
    </>
  );
}

function ChangeRow({ operation, largest }: { operation: OperationChange; largest: number }) {
  const { name, service, first, second, change } = operation;
  const width = `${largest === 0 ? 0 : (Math.abs(change) / largest) * 50}%`;
  return (
    <tr className="hover:bg-hover">
      <td className="truncate font-medium" title={name}>
        {name}
      </td>
      <td>
        <ServiceName service={service} />
      </td>
      <td className="text-end">
        {(first?.calls ?? 0) === (second?.calls ?? 0) ? (
          <span className="text-muted">{first?.calls}</span>
        ) : (
          `${first?.calls ?? 0} → ${second?.calls ?? 0}`
        )}
      </td>
      <td className="text-end">
        <SelfTime operation={first} />
      </td>
      <td className="text-end">
        <SelfTime operation={second} />
      </td>
      <td>
        <span className="relative block h-5">
          <span className="absolute inset-y-0 inset-s-1/2 border-s border-line" />
          <span
            className={cn(
              "absolute inset-y-1.5 rounded-xs",
              change > 0 ? "inset-s-1/2 bg-error" : "inset-e-1/2 bg-green",
            )}
            style={{ width }}
          />
          <span
            className={cn(
              "absolute leading-5",
              change > 0 ? "inset-e-1/2 pe-2" : "inset-s-1/2 ps-2",
              change === 0 && "text-muted",
            )}
          >
            {change === 0 ? "same" : `${change > 0 ? "+" : "−"}${formatDuration(Math.abs(change))}`}
          </span>
        </span>
      </td>
    </tr>
  );
}

function SelfTime({ operation }: { operation?: Operation }) {
  return operation ? (
    <Link
      to="/traces/$traceId"
      params={{ traceId: operation.slowest.span.traceId }}
      search={{ span: operation.slowest.value }}
      title="Open the slowest call"
      className="hover:underline"
    >
      {formatDuration(operation.self)}
    </Link>
  ) : (
    <span className="text-muted">–</span>
  );
}
