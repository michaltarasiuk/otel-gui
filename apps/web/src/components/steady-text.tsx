import type { ReactNode } from "react";

export function SteadyText({ children }: { children: ReactNode }) {
  return (
    <span className="inline-grid min-w-0 grid-cols-1 *:col-start-1 *:row-start-1 *:truncate">
      <span>{children}</span>
      <span aria-hidden="true" className="invisible font-semibold">
        {children}
      </span>
    </span>
  );
}
