import { ToggleGroup } from "@ui-sdk/react/toggle";
import { TIME_WINDOWS } from "../lib/time-window.ts";
import type { TimeWindow, WindowName } from "../lib/time-window.ts";
import { ToolbarToggle } from "./toolbar.tsx";

interface TimeRangeToggleProps {
  value: TimeWindow;
  onChange: (value: TimeWindow) => void;
}

const ALL = "all";

export function TimeRangeToggle({ value: { last, from, to }, onChange }: TimeRangeToggleProps) {
  const isAll = last === undefined && from === undefined && to === undefined;
  return (
    <ToggleGroup<WindowName | typeof ALL>
      aria-label="Time range"
      deselectable={false}
      value={last ? [last] : isAll ? [ALL] : []}
      onValueChange={([name]) =>
        onChange({
          last: name === ALL ? undefined : name,
          from: undefined,
          to: undefined,
        })
      }
      className="flex items-center gap-0.5"
    >
      {TIME_WINDOWS.map(({ name, label }) => (
        <ToolbarToggle key={name} value={name}>
          {label}
        </ToolbarToggle>
      ))}
      <ToolbarToggle value={ALL}>All</ToolbarToggle>
    </ToggleGroup>
  );
}
