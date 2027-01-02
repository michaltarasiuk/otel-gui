import { useRef } from "react";
import type { ReactNode } from "react";
import { cn } from "#/lib/cn.ts";
import { formatDuration, formatShare } from "#/lib/format.ts";
import type { CallSort } from "#/lib/overview-filters.ts";
import type { CallSummary } from "#/lib/queries.ts";
import { useRowKeys } from "#/lib/row-keys.ts";
import { DataTable, SkeletonCell, SkeletonRows, SortableHeader } from "./data-table.tsx";
import { SparkArea, SparkLine } from "./spark.tsx";

interface CallTableProps {
  firstColumn: string;
  rows?: CallSummary[];
  selected?: string;
  serviceOf: (row: CallSummary) => string;
  sort: CallSort;
  onSortChange: (sort: CallSort) => void;
  renderName: (row: CallSummary) => ReactNode;
}

const SKELETON_WIDTHS = [90, 60, 120, 80, 70];

export function CallTable(props: CallTableProps) {
  const { firstColumn, rows, selected, serviceOf, sort, onSortChange, renderName } = props;
  const body = useRef<HTMLTableSectionElement>(null);
  useRowKeys(body);

  function sortable(column: CallSort) {
    return { isNumeric: true, isSorted: column === sort, onSort: () => onSortChange(column) };
  }

  return (
    <DataTable className="min-w-140">
      <thead>
        <tr>
          <th>{firstColumn}</th>
          <SortableHeader className="w-18" {...sortable("calls")}>
            Calls
          </SortableHeader>
          <th className="w-28 @3xl:w-36">
            <span className="sr-only">Calls over time</span>
          </th>
          <SortableHeader className="w-19" {...sortable("failed")}>
            Failed
          </SortableHeader>
          <SortableHeader className="w-22" {...sortable("median")}>
            Median
          </SortableHeader>
          <SortableHeader className="w-20" {...sortable("p95")}>
            p95
          </SortableHeader>
          <th className="hidden w-36 @3xl:table-cell">
            <span className="sr-only">95th percentile over time</span>
          </th>
        </tr>
      </thead>
      {rows ? (
        <tbody ref={body}>
          {sortCalls(rows, sort).map((row) => (
            <tr
              key={row.name}
              className={cn("relative hover:bg-hover", row.name === selected && "bg-selected")}
            >
              <td>{renderName(row)}</td>
              <td className="text-end font-medium">{row.calls}</td>
              <td>
                <SparkArea
                  label="Calls over time"
                  counts={row.callCounts}
                  failedCounts={row.failedCounts}
                />
              </td>
              <td className={cn("text-end", row.failed > 0 ? "text-error-ink" : "text-muted")}>
                {formatShare(row.failed / row.calls)}
              </td>
              <td className="text-end">{formatDuration(row.median)}</td>
              <td className="text-end">{formatDuration(row.p95)}</td>
              <td className="hidden @3xl:table-cell">
                <SparkLine
                  label="95th percentile over time"
                  service={serviceOf(row)}
                  values={row.p95s}
                />
              </td>
            </tr>
          ))}
        </tbody>
      ) : (
        <SkeletonRows widths={SKELETON_WIDTHS}>
          {(width) => (
            <>
              <SkeletonCell width={width} />
              <SkeletonCell width={20} isNumeric />
              <SkeletonCell width={120} />
              <SkeletonCell width={24} isNumeric />
              <SkeletonCell width={44} isNumeric />
              <SkeletonCell width={44} isNumeric />
              <SkeletonCell width={120} className="hidden @3xl:table-cell" />
            </>
          )}
        </SkeletonRows>
      )}
    </DataTable>
  );
}

function sortCalls(rows: CallSummary[], sort: CallSort) {
  const valueOf = (row: CallSummary) => (sort === "failed" ? row.failed / row.calls : row[sort]);
  return rows.toSorted((a, b) => valueOf(b) - valueOf(a) || a.name.localeCompare(b.name));
}
