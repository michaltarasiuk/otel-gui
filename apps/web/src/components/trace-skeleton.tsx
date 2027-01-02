import { Resizable, ResizablePanel } from "@ui-sdk/react/resizable";
import { SkeletonBox } from "skullet/react";
import { DetailsSkeleton } from "./details.tsx";
import { SidePanel } from "./side-panel.tsx";
import { Toolbar } from "./toolbar.tsx";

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

export function TraceSkeleton({ hasDetails }: { hasDetails: boolean }) {
  return (
    <div inert className="appear-late flex h-full flex-col">
      <div className="h-18 shrink-0 border-b border-line px-3.5 pt-4.5">
        <div className="relative">
          {SPANS.map(({ level, name, start, size }) => (
            <div
              key={name}
              className="absolute"
              style={{ top: level * OVERVIEW_ROW_HEIGHT, left: `${start}%`, width: `${size}%` }}
            >
              <SkeletonBox width="100%" height={3} />
            </div>
          ))}
        </div>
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
          <WaterfallSkeleton />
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
