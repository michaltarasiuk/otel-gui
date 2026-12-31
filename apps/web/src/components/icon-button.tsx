import { useState } from "react";
import { Icon } from "./icon.tsx";
import type { IconName } from "./icon.tsx";

interface IconButtonProps {
  icon: IconName;
  label: string;
  onClick: () => void;
}

export const ICON_BUTTON_CLASS =
  "flex size-6.5 shrink-0 items-center justify-center rounded-[5px] text-muted hover:bg-hover hover:text-ink aria-disabled:pointer-events-none aria-disabled:opacity-40";
const COPIED_MS = 1500;

export function IconButton({ icon, label, onClick }: IconButtonProps) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className={ICON_BUTTON_CLASS}
    >
      <Icon name={icon} />
    </button>
  );
}

export function CopyButton({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    await navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), COPIED_MS);
  }

  return (
    <IconButton
      icon={copied ? "check" : "copy"}
      label={copied ? "Copied" : label}
      onClick={() => void copy()}
    />
  );
}
