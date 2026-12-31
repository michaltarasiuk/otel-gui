import { cn } from "../lib/cn.ts";
import { levelOf } from "../lib/log-filters.ts";

export function LogLevel({ severity }: { severity: number }) {
  const { name, label, className } = levelOf(severity);
  return (
    <span className="flex items-center gap-1.5">
      <span className={cn("size-2 shrink-0 rounded-full", className)} />
      <span className={name === "error" ? "text-error-ink" : ""}>{label}</span>
    </span>
  );
}
