import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@ui-sdk/react/popover";
import { useState } from "react";
import type { Hint } from "../lib/hints.ts";

interface TraceHintsProps {
  hints: Hint[];
  onSelect: (spanId: string) => void;
}

export function TraceHints({ hints, onSelect }: TraceHintsProps) {
  const [open, setOpen] = useState(false);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        disabled={hints.length === 0}
        className="h-6.5 cursor-default rounded-md px-2.25 whitespace-nowrap hover:bg-hover disabled:text-muted disabled:hover:bg-transparent aria-expanded:bg-hover"
      >
        Hints <span className="text-muted">{hints.length}</span>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        sideOffset={4}
        className="z-30 w-96 smooth-corners rounded-2xl border border-line bg-paper p-1.5 text-ui text-ink shadow-lg"
      >
        <PopoverTitle className="px-2 pt-1 pb-0.5 font-semibold">
          What to look at first
        </PopoverTitle>
        <ul>
          {hints.map(({ title, detail, target }) => (
            <li key={title + target}>
              <button
                type="button"
                onClick={() => {
                  onSelect(target);
                  setOpen(false);
                }}
                className="w-full cursor-default rounded-lg px-2 py-1.5 text-left hover:bg-hover"
              >
                <span className="block font-medium wrap-anywhere">{title}</span>
                <span className="block text-muted">{detail}</span>
              </button>
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
}
