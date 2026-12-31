import { ToggleGroup } from "@ui-sdk/react/toggle";
import { TIME_WINDOWS } from "../lib/time-window.ts";
import type { TimeWindow, WindowName } from "../lib/time-window.ts";
import { ToolbarToggle } from "./toolbar.tsx";

interface TimeRangeToggleProps {
  value: TimeWindow;
  onChange: (value: TimeWindow) => void;
  isPending?: boolean;
}

const ALL = "all";

export function TimeRangeToggle({ value, onChange, isPending = false }: TimeRangeToggleProps) {
  const { last, from, to } = value;
  const isRange = from !== undefined || to !== undefined;
  const chosen = last ?? (isRange ? undefined : ALL);
  return (
    <ToggleGroup<WindowName | typeof ALL>
      aria-label="Time range"
      deselectable={false}
      value={chosen ? [chosen] : []}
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
        <ToolbarToggle
          key={name}
          value={name}
          isPending={isPending && (isRange || chosen === name)}
        >
          {label}
        </ToolbarToggle>
      ))}
      <ToolbarToggle value={ALL} isPending={isPending && (isRange || chosen === ALL)}>
        All
      </ToolbarToggle>
    </ToggleGroup>
  );
}
