import { cn } from "../lib/cn.ts";
import { serviceClass } from "../lib/services.ts";

export function ServiceName({ service }: { service: string }) {
  return (
    <span className={cn("flex min-w-0 items-center gap-1.5", serviceClass(service))}>
      <span className="size-2 shrink-0 rounded-xs bg-(--service)" />
      <span className="truncate">{service}</span>
    </span>
  );
}
