import type { ReactNode } from "react";
import { SkeletonBox } from "skullet/react";
import { cn } from "../lib/cn.ts";

interface DataTableProps {
  className?: string;
  children: ReactNode;
}

export function DataTable({ className, children }: DataTableProps) {
  return (
    <table
      className={cn(
        "w-full table-fixed [&_tr>:first-child]:ps-3.5 border-separate border-spacing-0 tabular-nums [&_td]:h-7.75 [&_td]:border-b [&_td]:border-grid [&_td]:px-3 [&_thead]:text-small [&_thead]:text-muted [&_th]:sticky [&_th]:top-0 [&_th]:z-10 [&_th]:h-7.25 [&_th]:border-b [&_th]:border-line [&_th]:bg-paper [&_th]:px-3 [&_th]:font-normal",
        className,
      )}
    >
      {children}
    </table>
  );
}

interface SortableHeaderProps {
  className: string;
  isNumeric?: boolean;
  isSorted: boolean;
  isPending?: boolean;
  onSort: () => void;
  children: ReactNode;
}

export function SortableHeader(props: SortableHeaderProps) {
  const { className, isNumeric = false, isSorted, isPending = false, onSort, children } = props;
  return (
    <th
      className={cn(className, isNumeric && "text-end")}
      aria-sort={isSorted ? "descending" : undefined}
    >
      <button
        type="button"
        onClick={onSort}
        className={cn(
          "group inline-flex cursor-default gap-1 hover:text-ink",
          isNumeric && "flex-row-reverse",
        )}
      >
        {children}
        <span
          aria-hidden="true"
          className={!isSorted ? "opacity-0 group-hover:opacity-40" : isPending ? "pending" : ""}
        >
          ↓
        </span>
      </button>
    </th>
  );
}

export function SkeletonRows({ rows }: { rows: number[][] }) {
  return (
    <tbody aria-hidden="true" className="appear-late">
      {rows.map((widths, row) => (
        <tr key={row}>
          {widths.map((width, column) => (
            <td key={column}>
              <SkeletonBox width={width} height={9} />
            </td>
          ))}
        </tr>
      ))}
    </tbody>
  );
}
