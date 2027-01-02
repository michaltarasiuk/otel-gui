import { attributeTerm, wordTerm } from "#/lib/attributes.ts";
import { cn } from "#/lib/cn.ts";
import type { DurationSelection } from "#/lib/duration-chart.ts";
import { formatDuration } from "#/lib/format.ts";
import { commonAttributesQuery } from "#/lib/queries.ts";
import type { CommonAttribute } from "#/lib/queries.ts";
import { useQueryState } from "#/lib/query-state.ts";
import type { TraceFilters } from "#/lib/trace-filters.ts";
import { IconButton } from "./icon-button.tsx";

interface CommonAttributesProps {
  filters: TraceFilters;
  selection: DurationSelection;
  onFilter: (term: string) => void;
  onZoom: () => void;
  onClose: () => void;
}

export function CommonAttributes(props: CommonAttributesProps) {
  const { filters, selection, onFilter, onZoom, onClose } = props;
  const { data, isError, isOutdated } = useQueryState(commonAttributesQuery(filters, selection));

  return (
    <section
      aria-label="What the selected traces have in common"
      className="max-h-72 shrink-0 overflow-auto border-b border-line bg-chrome px-3.5 py-2"
    >
      <div className="flex items-center gap-3">
        <h2 className="font-semibold">What the selected traces have in common</h2>
        <span className="text-muted tabular-nums">
          {data && `${data.selected} selected, ${data.others} others, `}
          {formatDuration(selection.shortest)} – {formatDuration(selection.longest)}
        </span>
        <button
          type="button"
          onClick={onZoom}
          className="ms-auto h-6.5 cursor-default rounded-md px-2.25 hover:bg-ink/6"
        >
          Zoom to this time
        </button>
        <IconButton icon="close" label="Close the comparison" onClick={onClose} />
      </div>
      {isError && <p className="text-error-ink">Couldn't compare the traces.</p>}
      {data?.selected === 0 && <p className="text-muted">There are no traces in this area.</p>}
      {data && data.selected > 0 && data.attributes.length === 0 && (
        <p className="text-muted">Nothing sets them apart from the others.</p>
      )}
      {data && data.attributes.length > 0 && (
        <table className={cn("mt-1 w-full table-fixed tabular-nums", isOutdated && "pending")}>
          <thead className="text-small text-muted">
            <tr>
              <th className="font-normal">Attribute</th>
              <th className="w-1/4 font-normal">Selected</th>
              <th className="w-1/4 font-normal">Others</th>
            </tr>
          </thead>
          <tbody>
            {data.attributes.map((attribute) => (
              <AttributeRow
                key={`${attribute.key}=${attribute.value}`}
                attribute={attribute}
                onFilter={onFilter}
              />
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

interface AttributeRowProps {
  attribute: CommonAttribute;
  onFilter: (term: string) => void;
}

function AttributeRow({ attribute, onFilter }: AttributeRowProps) {
  const { key, value, selected, others } = attribute;
  const term = key === "span" ? wordTerm(value) : attributeTerm(key, value);
  return (
    <tr className="hover:bg-hover">
      <td>
        <button
          type="button"
          title={term === null ? "Too long to search for" : "Add to the search"}
          disabled={term === null}
          onClick={() => term !== null && onFilter(term)}
          className="flex h-6 w-full min-w-0 cursor-default items-center gap-2 text-start"
        >
          <span className="shrink-0 text-muted">{key}</span>
          <span className="truncate font-mono text-small">{value}</span>
        </button>
      </td>
      <Share value={selected} className="bg-focus/40" />
      <Share value={others} className="bg-field" />
    </tr>
  );
}

function Share({ value, className }: { value: number; className: string }) {
  return (
    <td>
      <span className="flex items-center gap-2">
        <span className="w-9 text-end">{Math.round(value * 100)}%</span>
        <span className="me-4 h-2 flex-1">
          <span
            className={cn("block h-full rounded-xs", className)}
            style={{ width: `${value * 100}%` }}
          />
        </span>
      </span>
    </td>
  );
}
