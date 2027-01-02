import { cn } from "#/lib/cn.ts";
import { formatDuration, formatShare } from "#/lib/format.ts";
import type { ServiceVersion } from "#/lib/queries.ts";
import { DataTable, SkeletonCell, SkeletonRows } from "./data-table.tsx";
import { Field } from "./toolbar.tsx";

type Operation = ServiceVersion["operations"][number];

interface VersionComparisonProps {
  versions?: ServiceVersion[];
  before: string;
  after: string;
  onChange: (before: string, after: string) => void;
}

const SMALL_CHANGE = 0.1;
const SKELETON_WIDTHS = [90, 60, 120, 80, 70];

export function VersionComparison({ versions, before, after, onChange }: VersionComparisonProps) {
  const first = operationsOf(versions, before);
  const second = operationsOf(versions, after);
  const names = [...new Set([...second.keys(), ...first.keys()])];

  return (
    <>
      <div className="flex items-center gap-2 px-3.5 pb-2.5">
        <VersionSelect
          label="Before"
          versions={versions}
          value={before}
          onChange={(version) => onChange(version, after)}
        />
        <VersionSelect
          label="After"
          versions={versions}
          value={after}
          onChange={(version) => onChange(before, version)}
        />
      </div>
      <DataTable className="min-w-140">
        <thead>
          <tr>
            <th>Operation</th>
            <th className="w-24 text-end">Calls</th>
            <th className="w-24 text-end">Failed</th>
            <th className="w-32 text-end">Median</th>
            <th className="w-32 text-end">p95</th>
          </tr>
        </thead>
        {versions ? (
          <tbody>
            {names.map((name) => (
              <OperationRow
                key={name}
                name={name}
                first={first.get(name)}
                second={second.get(name)}
              />
            ))}
          </tbody>
        ) : (
          <SkeletonRows widths={SKELETON_WIDTHS}>
            {(width) => (
              <>
                <SkeletonCell width={width} />
                <SkeletonCell width={44} isNumeric />
                <SkeletonCell width={24} isNumeric />
                <SkeletonCell width={80} isNumeric />
                <SkeletonCell width={80} isNumeric />
              </>
            )}
          </SkeletonRows>
        )}
      </DataTable>
    </>
  );
}

function byVersion(first: string, second: string) {
  return first.localeCompare(second, "en", { numeric: true });
}

function operationsOf(versions: ServiceVersion[] = [], name: string) {
  const operations = versions.find(({ version }) => version === name)?.operations ?? [];
  return new Map(operations.map((operation) => [operation.name, operation]));
}

interface VersionSelectProps {
  label: string;
  versions?: ServiceVersion[];
  value: string;
  onChange: (version: string) => void;
}

function VersionSelect({ label, versions = [], value, onChange }: VersionSelectProps) {
  const names = new Set([value, ...versions.map(({ version }) => version)]);
  return (
    <Field>
      {label}
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="max-w-36 bg-transparent text-ink outline-none"
      >
        {[...names].sort(byVersion).map((version) => (
          <option key={version}>{version}</option>
        ))}
      </select>
    </Field>
  );
}

interface OperationRowProps {
  name: string;
  first?: Operation;
  second?: Operation;
}

function OperationRow({ name, first, second }: OperationRowProps) {
  const firstShare = first && first.failed / first.calls;
  const secondShare = second && second.failed / second.calls;
  return (
    <tr className="hover:bg-hover">
      <td className="truncate font-medium" title={name}>
        {name}
      </td>
      <td className="text-end">
        <span className="text-muted">{first?.calls ?? 0} →</span> {second?.calls ?? 0}
      </td>
      <td className="text-end">
        {firstShare !== undefined && secondShare !== undefined && firstShare !== secondShare && (
          <span className="text-muted">{formatShare(firstShare)} → </span>
        )}
        {secondShare !== undefined && (
          <span className={secondShare > (firstShare ?? 0) ? "text-error-ink" : ""}>
            {formatShare(secondShare)}
          </span>
        )}
      </td>
      <td className="text-end">
        <Change before={first?.median} after={second?.median} />
      </td>
      <td className="text-end">
        <Change before={first?.p95} after={second?.p95} />
      </td>
    </tr>
  );
}

function Change({ before, after }: { before?: number; after?: number }) {
  if (after === undefined) return <span className="text-muted">not called</span>;
  if (before === undefined) return `${formatDuration(after)} new`;

  if (before === 0) return formatDuration(after);

  const change = after / before - 1;
  const isSmall = Math.abs(change) < SMALL_CHANGE;
  return (
    <span title={`${formatDuration(before)} before`}>
      {formatDuration(after)}{" "}
      <span
        className={cn(
          "inline-block w-11",
          isSmall ? "text-muted" : change > 0 ? "text-error-ink" : "text-green",
        )}
      >
        {change < 0 ? "−" : "+"}
        {Math.round(Math.abs(change) * 100)}%
      </span>
    </span>
  );
}
