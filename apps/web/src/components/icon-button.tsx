import { useState } from "react";
import { Icon } from "./icon.tsx";
import type { IconName } from "./icon.tsx";

interface IconButtonProps {
  icon: IconName;
  label: string;
  onClick: () => void;
}

const COPIED_MS = 1500;

export function IconButton({ icon, label, onClick }: IconButtonProps) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className="flex size-6.5 shrink-0 items-center justify-center rounded-md text-muted hover:bg-ink/6 hover:text-ink"
    >
      <Icon name={icon} />
    </button>
  );
}

interface CopyButtonProps {
  text: string;
  label: string;
  icon?: IconName;
}

export function CopyButton({ text, label, icon = "copy" }: CopyButtonProps) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    await navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), COPIED_MS);
  }

  return (
    <IconButton
      icon={copied ? "check" : icon}
      label={copied ? "Copied" : label}
      onClick={() => void copy()}
    />
  );
}
