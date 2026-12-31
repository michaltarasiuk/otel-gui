import { ResizableHandle, ResizablePanel } from "@ui-sdk/react/resizable";
import type { ReactNode } from "react";

export function SidePanel({ size, children }: { size: `${number}px`; children: ReactNode }) {
  return (
    <>
      <ResizableHandle
        aria-label="Resize details"
        className="w-px bg-line focus-visible:bg-focus data-dragging:bg-focus data-hovering:bg-focus"
      />
      <ResizablePanel id="details" defaultSize={size} minSize="280px" className="min-w-0">
        {children}
      </ResizablePanel>
    </>
  );
}
