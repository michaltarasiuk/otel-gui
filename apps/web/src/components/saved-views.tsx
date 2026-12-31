import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@ui-sdk/react/popover";
import { useState } from "react";
import { readViews, withView, writeViews } from "../lib/saved-views.ts";
import type { SavedView } from "../lib/saved-views.ts";
import { NO_FILTERS } from "../lib/trace-filters.ts";
import type { TraceFilters } from "../lib/trace-filters.ts";
import { IconButton } from "./icon-button.tsx";
import { Field } from "./toolbar.tsx";

interface SavedViewsProps {
  filters: TraceFilters;
  onFiltersChange: (filters: TraceFilters) => void;
}

export function SavedViews({ filters, onFiltersChange }: SavedViewsProps) {
  const [open, setOpen] = useState(false);
  const [views, setViews] = useState(readViews);
  const [name, setName] = useState("");

  function changeOpen(isOpen: boolean) {
    if (isOpen) setViews(readViews());
    setOpen(isOpen);
  }

  function change(changeStored: (stored: SavedView[]) => SavedView[]) {
    const changed = changeStored(readViews());
    setViews(changed);
    writeViews(changed);
  }

  return (
    <Popover open={open} onOpenChange={changeOpen}>
      <PopoverTrigger className="h-6.5 cursor-default rounded-md px-2.25 hover:bg-hover aria-expanded:bg-hover">
        Views
      </PopoverTrigger>
      <PopoverContent
        align="end"
        sideOffset={4}
        className="popup z-30 w-72 smooth-corners rounded-2xl border border-line bg-paper p-3 text-ui text-ink shadow-lg"
      >
        <PopoverTitle className="px-1 font-semibold">Saved views</PopoverTitle>
        {views.length === 0 && (
          <p className="px-1 py-1 text-muted">Save the current filters to come back to them.</p>
        )}
        <ul className="my-1 max-h-60 overflow-auto">
          {views.map((view) => (
            <li key={view.name} className="flex items-center rounded-md hover:bg-hover">
              <button
                type="button"
                onClick={() => {
                  onFiltersChange({
                    ...NO_FILTERS,
                    sort: undefined,
                    chart: undefined,
                    ...view.filters,
                  });
                  setOpen(false);
                }}
                className="min-w-0 flex-1 cursor-default truncate px-1 py-1 text-start"
              >
                {view.name}
              </button>
              <IconButton
                icon="close"
                label={`Delete ${view.name}`}
                onClick={() =>
                  change((stored) => stored.filter((other) => other.name !== view.name))
                }
              />
            </li>
          ))}
        </ul>
        <form
          className="flex gap-1.5"
          onSubmit={(event) => {
            event.preventDefault();
            if (name.trim() === "") return;
            change((stored) => withView(stored, { name: name.trim(), filters }));
            setName("");
          }}
        >
          <Field className="min-w-0 flex-1">
            <input
              aria-label="Name of the view"
              placeholder="Name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              className="min-w-0 flex-1 bg-transparent text-ink outline-none"
            />
          </Field>
          <button
            type="submit"
            className="h-6.5 cursor-default rounded-md border border-field px-2.25 hover:bg-hover"
          >
            Save
          </button>
        </form>
      </PopoverContent>
    </Popover>
  );
}
