import {
  Dialog,
  DialogBackdrop,
  DialogClose,
  DialogContent,
  DialogTitle,
} from "@ui-sdk/react/dialog";
import { useState } from "react";
import { useShortcuts } from "../lib/shortcuts.ts";
import { IconButton } from "./icon-button.tsx";
import { Icon } from "./icon.tsx";

interface ShortcutGroup {
  title: string;
  shortcuts: [keys: string[], action: string][];
}

const SHORTCUT_GROUPS: ShortcutGroup[] = [
  {
    title: "Everywhere",
    shortcuts: [
      [["↓", "↑"], "Next or previous row"],
      [["j", "k"], "Same as ↓ and ↑"],
      [["Enter"], "Open the row"],
      [["?"], "Show these shortcuts"],
    ],
  },
  {
    title: "In a trace",
    shortcuts: [
      [["→", "←"], "Expand or collapse a span"],
      [["/"], "Search"],
      [["n", "N"], "Next or previous match"],
      [["c"], "Only the critical path"],
      [["e"], "Only errors"],
      [["s"], "Only the slowest 10%"],
      [["+", "-"], "Zoom in or out"],
      [["0"], "Reset zoom"],
      [["[", "]"], "Newer or older trace"],
      [["Esc"], "Close the details, then reset zoom"],
    ],
  },
];

export function ShortcutsHelp() {
  const [open, setOpen] = useState(false);
  useShortcuts({ "?": () => setOpen(true) });

  return (
    <>
      <IconButton icon="keyboard" label="Keyboard shortcuts (?)" onClick={() => setOpen(true)} />
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogBackdrop className="fixed inset-0 bg-black/30" />
        <DialogContent className="fixed inset-0 m-auto h-fit max-h-dvh w-96 max-w-full overflow-auto smooth-corners rounded-3xl border border-line bg-paper p-5 text-ui text-ink shadow-lg">
          <div className="flex items-center justify-between">
            <DialogTitle className="text-sm font-semibold">Keyboard shortcuts</DialogTitle>
            <DialogClose
              aria-label="Close"
              className="flex size-6.5 items-center justify-center rounded-md text-muted hover:bg-ink/6 hover:text-ink"
            >
              <Icon name="close" />
            </DialogClose>
          </div>
          {SHORTCUT_GROUPS.map(({ title, shortcuts }) => (
            <section key={title} className="mt-3">
              <h3 className="mb-1 text-small text-muted">{title}</h3>
              <dl>
                {shortcuts.map(([keys, action]) => (
                  <div key={action} className="flex h-6.5 items-center border-t border-grid">
                    <dt className="flex w-24 gap-1">
                      {keys.map((key) => (
                        <kbd
                          key={key}
                          className="min-w-5 rounded-sm border border-line bg-chrome px-1 text-center font-mono text-tiny"
                        >
                          {key}
                        </kbd>
                      ))}
                    </dt>
                    <dd>{action}</dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </DialogContent>
      </Dialog>
    </>
  );
}
