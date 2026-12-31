import { Toggle } from "@ui-sdk/react/toggle";
import { Arc } from "loading-dev";
import { useRef } from "react";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "../lib/cn.ts";
import { useShortcuts } from "../lib/shortcuts.ts";
import { Icon } from "./icon.tsx";
import { SteadyText } from "./steady-text.tsx";

export function Toolbar({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-9.5 shrink-0 flex-wrap items-center gap-x-1.5 gap-y-1 border-b border-line px-2.5 py-1.25">
      {children}
    </div>
  );
}

interface FieldProps {
  className?: string;
  children: ReactNode;
}

export function Field({ className, children }: FieldProps) {
  return (
    <label
      className={cn(
        "flex h-6.5 items-center gap-1.5 rounded-md border border-field px-2 text-muted focus-within:outline-2 focus-within:-outline-offset-1 focus-within:outline-focus",
        className,
      )}
    >
      {children}
    </label>
  );
}

interface SearchFieldProps {
  label: string;
  placeholder: string;
  value: string;
  onValueChange: (value: string) => void;
  onEnter: (input: HTMLInputElement, isShifted: boolean) => void;
  isPending?: boolean;
}

export function SearchField({
  label,
  placeholder,
  value,
  onValueChange,
  onEnter,
  isPending = false,
}: SearchFieldProps) {
  const search = useRef<HTMLInputElement>(null);
  useShortcuts({ "/": () => search.current?.select() });

  return (
    <Field className="min-w-0 basis-60 xl:basis-75">
      {isPending ? <Arc size={14} /> : <Icon name="find" size={14} />}
      <input
        ref={search}
        type="search"
        aria-label={label}
        placeholder={placeholder}
        value={value}
        onChange={(event) => onValueChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            onEnter(event.currentTarget, event.shiftKey);
          } else if (event.key === "Escape") {
            event.preventDefault();
            if (value === "") event.currentTarget.blur();
            else onValueChange("");
          }
        }}
        className="min-w-0 flex-1 bg-transparent text-ink outline-none"
      />
    </Field>
  );
}

interface ToolbarToggleProps extends ComponentProps<typeof Toggle> {
  children: ReactNode;
  isPending?: boolean;
}

export function ToolbarToggle({ children, isPending = false, ...props }: ToolbarToggleProps) {
  return (
    <Toggle
      {...props}
      className={cn(
        "h-6.5 cursor-default rounded-md px-2.25 whitespace-nowrap hover:bg-hover data-pressed:bg-selected data-pressed:font-medium",
        isPending && "pending",
      )}
    >
      <SteadyText>{children}</SteadyText>
    </Toggle>
  );
}

export function Separator() {
  return <span className="h-4 w-px bg-line" />;
}
