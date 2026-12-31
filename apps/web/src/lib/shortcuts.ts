import { useEffect, useEffectEvent } from "react";

type Shortcuts = Partial<Record<string, () => void>>;

const TYPING = "input, textarea, select, [role=dialog]";

export function useShortcuts(shortcuts: Shortcuts, ignoredIn = TYPING) {
  const handleKey = useEffectEvent((event: KeyboardEvent) => {
    const shortcut = shortcuts[event.key];
    const isIgnored = event.target instanceof Element && event.target.closest(ignoredIn);
    if (!shortcut || isIgnored || event.metaKey || event.ctrlKey) return;
    event.preventDefault();
    event.stopPropagation();
    shortcut();
  });

  useEffect(() => {
    const listener = (event: KeyboardEvent) => handleKey(event);
    window.addEventListener("keydown", listener, { capture: true });
    return () => window.removeEventListener("keydown", listener, { capture: true });
  }, []);
}
