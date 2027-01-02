import { useState } from "react";
import { cn } from "#/lib/cn.ts";
import { formatDuration } from "#/lib/format.ts";
import { summarizeOperations } from "#/lib/operations.ts";
import type { Operation } from "#/lib/operations.ts";
import { serviceClass } from "#/lib/services.ts";
import type { SpanNode } from "#/lib/span-tree.ts";
import { DataTable, SkeletonCell, SkeletonRows, SortableHeader } from "./data-table.tsx";
import { ServiceName } from "./service-name.tsx";

type OperationSort = "calls" | "total" | "self" | "average" | "errors";

const SKELETON_WIDTHS = [110, 80, 130, 95, 70, 120, 85, 105, 75, 125, 90, 115, 100, 65];

interface TraceOperationsProps {
  nodes?: SpanNode[];
  selected: SpanNode | undefined;
  onSelect: (spanId: string) => void;
}

export function TraceOperations({ nodes, selected, onSelect }: TraceOperationsProps) {
  const [sort, setSort] = useState<OperationSort>("self");
  const operations = nodes && summarizeOperations(nodes).sort((a, b) => b[sort] - a[sort]);
  const highestSelf = Math.max(...(operations ?? []).map(({ self }) => self));

  function sortable(column: OperationSort) {
    return { isNumeric: true, isSorted: column === sort, onSort: () => setSort(column) };
  }

  return (
    <div className="h-full overflow-auto">
      <DataTable className="min-w-190">
        <thead>
          <tr>
            <th>Operation</th>
            <th className="w-28">Service</th>
            <SortableHeader className="w-20" {...sortable("calls")}>
              Calls
            </SortableHeader>
            <SortableHeader className="w-24" {...sortable("total")}>
              Total
            </SortableHeader>
            <SortableHeader className="w-24" {...sortable("average")}>
              Average
            </SortableHeader>
            <SortableHeader className="w-20" {...sortable("errors")}>
              Errors
            </SortableHeader>
            <SortableHeader className="w-48" {...sortable("self")}>
              Self time
            </SortableHeader>
          </tr>
        </thead>
        {operations ? (
          <tbody>
            {operations.map((operation) => (
              <OperationRow
                key={operation.id}
                operation={operation}
                highestSelf={highestSelf}
                isSelected={selected !== undefined && operation.spans.has(selected)}
                onSelect={() => onSelect(operation.slowest.value)}
              />
            ))}
          </tbody>
        ) : (
          <SkeletonRows widths={SKELETON_WIDTHS}>
            {(width) => (
              <>
                <SkeletonCell width={width} />
                <SkeletonCell width={54} />
                <SkeletonCell width={14} isNumeric />
                <SkeletonCell width={44} isNumeric />
                <SkeletonCell width={44} isNumeric />
                <SkeletonCell width={8} isNumeric />
                <SkeletonCell width={150} isNumeric />
              </>
            )}
          </SkeletonRows>
        )}
      </DataTable>
    </div>
  );
}

interface OperationRowProps {
  operation: Operation;
  highestSelf: number;
  isSelected: boolean;
  onSelect: () => void;
}

function OperationRow({ operation, highestSelf, isSelected, onSelect }: OperationRowProps) {
  const { name, service, calls, total, average, errors, self } = operation;
  return (
    <tr className={cn("relative hover:bg-hover", isSelected && "bg-selected")}>
      <td className="truncate">
        <button
          type="button"
          title="Select the slowest call"
          onClick={onSelect}
          className="cursor-default font-medium outline-none after:absolute after:inset-0 focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-focus"
        >
          {name}
        </button>
      </td>
      <td>
        <ServiceName service={service} />
      </td>
      <td className="text-end">{calls}</td>
      <td className="text-end">{formatDuration(total)}</td>
      <td className="text-end">{formatDuration(average)}</td>
      <td className={cn("text-end", errors > 0 ? "text-error-ink" : "text-muted")}>{errors}</td>
      <td>
        <span className={cn("flex items-center gap-2", serviceClass(service))}>
          <span className="h-2 flex-1">
            <span
              className="ms-auto block h-full rounded-xs bg-(--service)"
              style={{ width: `${highestSelf === 0 ? 0 : (self / highestSelf) * 100}%` }}
            />
          </span>
          <span className="w-16 text-end">{formatDuration(self)}</span>
        </span>
      </td>
    </tr>
  );
}
