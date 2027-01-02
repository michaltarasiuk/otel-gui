import { Resizable, ResizablePanel } from "@ui-sdk/react/resizable";
import { noop } from "@tanstack/react-query";
import { SkeletonBox } from "skullet/react";
import { SkeletonCell, SkeletonRows } from "./data-table.tsx";
import { DetailsSkeleton } from "./details.tsx";
import { SidePanel } from "./side-panel.tsx";
import { Toolbar } from "./toolbar.tsx";
import { AiCallTable } from "./trace-ai-calls.tsx";
import { TraceOperations } from "./trace-operations.tsx";
import type { TraceViewName } from "./trace-toolbar.tsx";

interface TraceSkeletonProps {
  view: TraceViewName;
  hasDetails: boolean;
}

const SPANS = [
  { level: 0, name: 90, start: 0, size: 100 },
  { level: 1, name: 80, start: 1, size: 12 },
  { level: 1, name: 60, start: 13, size: 74 },
  { level: 2, name: 100, start: 14, size: 10 },
  { level: 2, name: 85, start: 24, size: 32 },
  { level: 3, name: 70, start: 26, size: 20 },
  { level: 3, name: 95, start: 46, size: 9 },
  { level: 2, name: 110, start: 57, size: 29 },
  { level: 3, name: 75, start: 58, size: 27 },
  { level: 1, name: 65, start: 88, size: 11 },
];
const OVERVIEW_ROW_HEIGHT = 6;
const FLAME_ROW_HEIGHT = 22;
const AI_CALL_WIDTHS = [110, 80, 130, 95, 70, 120];

export function TraceSkeleton({ view, hasDetails }: TraceSkeletonProps) {
  return (
    <div inert className="appear-late flex h-full flex-col">
      <div className="h-18 shrink-0 border-b border-line px-3.5 pt-4.5">
        <Bars rowHeight={OVERVIEW_ROW_HEIGHT} barHeight={3} />
      </div>
      <Toolbar>
        <span className="h-6.5 min-w-0 basis-60 rounded-md border border-field xl:basis-75" />
        <span className="flex gap-5 ps-4">
          <SkeletonBox width={76} height={9} />
          <SkeletonBox width={44} height={9} />
          <SkeletonBox width={76} height={9} />
        </span>
        <span className="ms-auto flex gap-5 pe-2">
          <SkeletonBox width={56} height={9} />
          <SkeletonBox width={68} height={9} />
          <SkeletonBox width={60} height={9} />
        </span>
      </Toolbar>
      <Resizable autoSaveId="trace-details" className="min-h-0 flex-1">
        <ResizablePanel id="waterfall" minSize="320px" className="min-w-0">
          {view === "flame" ? (
            <div className="mx-3.5 pt-7">
              <Bars rowHeight={FLAME_ROW_HEIGHT} barHeight={20} />
            </div>
          ) : view === "operations" ? (
            <TraceOperations selected={undefined} onSelect={noop} />
          ) : view === "ai" ? (
            <div className="h-full overflow-hidden">
              <AiCallTable>
                <SkeletonRows widths={AI_CALL_WIDTHS}>
                  {(width) => (
                    <>
                      <SkeletonCell width={width} />
                      <SkeletonCell width={100} />
                      <SkeletonCell width={34} isNumeric />
                      <SkeletonCell width={34} isNumeric />
                      <SkeletonCell width={44} isNumeric />
                      <SkeletonCell width={44} isNumeric />
                    </>
                  )}
                </SkeletonRows>
              </AiCallTable>
            </div>
          ) : (
            <WaterfallSkeleton />
          )}
        </ResizablePanel>
        {hasDetails && (
          <SidePanel size="392px">
            <DetailsSkeleton />
          </SidePanel>
        )}
      </Resizable>
    </div>
  );
}

function Bars({ rowHeight, barHeight }: { rowHeight: number; barHeight: number }) {
  return (
    <div className="relative">
      {SPANS.map(({ level, name, start, size }) => (
        <div
          key={name}
          className="absolute"
          style={{ top: level * rowHeight, left: `${start}%`, width: `${size}%` }}
        >
          <SkeletonBox width="100%" height={barHeight} />
        </div>
      ))}
    </div>
  );
}

function WaterfallSkeleton() {
  return (
    <div className="h-full overflow-hidden">
      <div className="flex h-7 min-w-195 items-center border-b border-line text-small text-muted">
        <div className="w-75 shrink-0 ps-7.75">Span</div>
        <div className="w-24 shrink-0">Service</div>
        <div className="w-19 shrink-0 pe-3.5 text-end">Duration</div>
        <div className="me-3.5 h-full min-w-0 flex-1 border-s border-line" />
      </div>
      {SPANS.map(({ level, name, start, size }) => (
        <div key={name} className="flex h-6.75 min-w-195 items-center">
          <div className="w-75 shrink-0" style={{ paddingInlineStart: 31 + level * 14 }}>
            <SkeletonBox width={name} height={9} />
          </div>
          <div className="w-24 shrink-0">
            <SkeletonBox width={54} height={9} />
          </div>
          <div className="w-19 shrink-0 pe-3.5">
            <SkeletonBox width={42} height={9} className="ms-auto" />
          </div>
          <div className="me-3.5 flex h-full min-w-0 flex-1 items-center border-s border-line">
            <div style={{ marginInlineStart: `${start}%`, width: `${size}%` }}>
              <SkeletonBox width="100%" height={15} />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
