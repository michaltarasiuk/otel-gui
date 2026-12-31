import type { RefObject } from "react";
import { useShortcuts } from "./shortcuts.ts";

export function useRowKeys(body: RefObject<HTMLElement | null>) {
  function moveFocus(step: 1 | -1) {
    const rows = [...(body.current?.querySelectorAll<HTMLElement>("[data-row]") ?? [])];
    const current = rows.findIndex((row) => row === document.activeElement);
    const next = rows[Math.min(Math.max(current + step, 0), rows.length - 1)];
    next?.focus({ preventScroll: true });
    (next?.closest("tr") ?? next)?.scrollIntoView({ block: "nearest" });
  }

  useShortcuts({
    ArrowDown: () => moveFocus(1),
    ArrowUp: () => moveFocus(-1),
    j: () => moveFocus(1),
    k: () => moveFocus(-1),
  });
}
