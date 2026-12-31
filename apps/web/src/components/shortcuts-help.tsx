import { useState } from "react";
import { useShortcuts } from "../lib/shortcuts.ts";
import { IconButton } from "./icon-button.tsx";
import { Modal } from "./modal.tsx";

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
      [["⌘ K"], "Search everything, Ctrl K outside macOS"],
      [["/"], "Search on this page"],
      [["e"], "Only errors"],
      [["?"], "Show these shortcuts"],
    ],
  },
  {
    title: "In the trace and log lists",
    shortcuts: [
      [["p"], "Pause or resume live updates"],
      [["g"], "Group similar logs"],
    ],
  },
  {
    title: "In a trace",
    shortcuts: [
      [["→", "←"], "Expand or collapse a span"],
      [["n", "N"], "Next or previous match"],
      [["c"], "Only the critical path"],
      [["s"], "Only the slowest 10%"],
      [["+", "-"], "Zoom in or out"],
      [["f"], "Zoom to the selected span"],
      [["0"], "Reset zoom"],
      [["[", "]"], "Previous or next trace in the list"],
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
      <Modal title="Keyboard shortcuts" open={open} onOpenChange={setOpen}>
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
      </Modal>
    </>
  );
}
