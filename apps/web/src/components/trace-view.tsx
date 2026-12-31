import { Resizable, ResizableHandle, ResizablePanel } from "@ui-sdk/react/resizable";
import { useState } from "react";
import { findRow, reveal } from "../lib/rows.ts";
import type { SpanTree } from "../lib/span-tree.ts";
import { GroupDetails, SpanDetails } from "./span-details.tsx";
import { TraceWaterfall } from "./trace-waterfall.tsx";

interface TraceViewProps {
  tree: SpanTree;
  selected: string | null;
  onSelect: (value: string | null) => void;
}

export function TraceView({ tree, selected, onSelect }: TraceViewProps) {
  const [toggled, setToggled] = useState(() => reveal(findRow(tree, selected), new Set()));
  const [revealed, setRevealed] = useState(selected);
  const selectedRow = findRow(tree, selected);
  const Details = selectedRow?.isGroup ? GroupDetails : SpanDetails;

  // Links and search can select a span inside a closed row.
  if (revealed !== selected) {
    setRevealed(selected);
    setToggled(reveal(selectedRow, toggled));
  }

  return (
    <Resizable autoSaveId="trace-details" className="h-full">
      <ResizablePanel id="waterfall" minSize="320px" className="min-w-0">
        <TraceWaterfall
          tree={tree}
          selected={selected}
          onSelect={onSelect}
          toggled={toggled}
          onToggledChange={setToggled}
        />
      </ResizablePanel>
      {selectedRow && (
        <>
          <ResizableHandle
            aria-label="Resize details"
            className="w-px bg-line focus-visible:bg-focus data-dragging:bg-focus data-hovering:bg-focus"
          />
          <ResizablePanel id="details" defaultSize="392px" minSize="280px" className="min-w-0">
            <Details key={selectedRow.value} node={selectedRow} onClose={() => onSelect(null)} />
          </ResizablePanel>
        </>
      )}
    </Resizable>
  );
}
