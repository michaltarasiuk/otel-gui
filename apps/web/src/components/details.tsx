import { TabsTab } from "@ui-sdk/react/tabs";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { SkeletonBox } from "skullet/react";
import { attributeQuery, formatAttribute } from "#/lib/attributes.ts";
import type { Attribute } from "#/lib/attributes.ts";
import { CopyButton, IconButton } from "./icon-button.tsx";
import { Icon } from "./icon.tsx";
import { ServiceName } from "./service-name.tsx";
import { SteadyText } from "./steady-text.tsx";

type SearchTarget = "traces" | "logs";

const SKELETON_WIDTHS = [120, 90, 150, 70, 110, 140, 80, 100];

interface HeaderProps {
  title: string;
  service: string;
  kind?: string;
  actions?: ReactNode;
  onClose: () => void;
}

export function DetailsHeader({ title, service, kind, actions, onClose }: HeaderProps) {
  return (
    <div className="flex items-start gap-1.5 ps-3.5 pe-2 pt-2">
      <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 py-0.75">
        <h2 className="min-w-0 text-sm font-semibold wrap-anywhere">{title}</h2>
        <span className="flex min-w-0 text-muted">
          <ServiceName service={service} />
          {kind && `, ${kind}`}
        </span>
      </div>
      <div className="ms-auto flex">
        {actions}
        <IconButton icon="close" label="Close details" onClick={onClose} />
      </div>
    </div>
  );
}

interface FactsProps {
  facts: [label: string, value: string][];
  children?: ReactNode;
}

export function Facts({ facts, children }: FactsProps) {
  return (
    <div className="flex flex-wrap gap-x-4.5 px-3.5 pt-0.5 pb-2.5 text-muted tabular-nums">
      <dl className="contents">
        {facts.map(([label, value]) => (
          <div key={label} className="flex gap-1">
            <dt>{label}</dt>
            <dd className="text-ink">{value}</dd>
          </div>
        ))}
      </dl>
      {children}
    </div>
  );
}

export function Tab({
  value,
  count,
  children,
}: {
  value: string;
  count?: number;
  children: string;
}) {
  return (
    <TabsTab value={value} className="tab">
      <SteadyText>
        {children} {count ? count : null}
      </SteadyText>
    </TabsTab>
  );
}

interface AttributeListProps {
  attributes: Attribute[];
  searchIn?: SearchTarget;
}

export function AttributeList({ attributes, searchIn }: AttributeListProps) {
  return (
    attributes.length > 0 && (
      <dl>
        {attributes.map(({ key = "", value }) => (
          <Row
            key={key}
            label={key}
            value={formatAttribute(value)}
            query={searchIn && attributeQuery({ key, value })}
            searchIn={searchIn}
          />
        ))}
      </dl>
    )
  );
}

interface RowProps {
  label: string;
  value: string;
  query?: string | null;
  searchIn?: SearchTarget;
}

export function Row({ label, value, query, searchIn = "traces" }: RowProps) {
  return (
    <div className="group relative flex px-3.5 py-0.75 leading-4.75 hover:bg-hover">
      <dt className="w-43 shrink-0 wrap-anywhere text-muted">{label}</dt>
      <dd className="min-w-0 flex-1 font-mono text-small leading-4.75 wrap-anywhere whitespace-pre-wrap">
        {value}
      </dd>
      <span className="absolute top-0 inset-e-1 flex bg-hover opacity-0 group-hover:opacity-100 focus-within:opacity-100">
        {query && (
          <Link
            to={searchIn === "logs" ? "/logs" : "/"}
            search={{ query }}
            aria-label={`Find ${searchIn} with this ${label}`}
            title={`Find ${searchIn} with this value`}
            className="flex size-6.5 items-center justify-center rounded-md text-muted hover:bg-ink/6 hover:text-ink"
          >
            <Icon name="find" />
          </Link>
        )}
        <CopyButton text={value} label={`Copy ${label}`} />
      </span>
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="px-3.5 py-1 text-muted">{children}</p>;
}

export function DetailsSkeleton() {
  return (
    <div aria-hidden="true" className="appear-late flex flex-col gap-4 px-3.5 pt-4">
      <SkeletonBox width={160} height={11} />
      <SkeletonBox width={280} height={9} className="max-w-full" />
      <div className="mt-2 flex flex-col gap-4 border-t border-line pt-4">
        {SKELETON_WIDTHS.map((width) => (
          <div key={width} className="flex">
            <span className="w-43 shrink-0">
              <SkeletonBox width={width} height={9} />
            </span>
            <SkeletonBox width={220 - width} height={9} />
          </div>
        ))}
      </div>
    </div>
  );
}
