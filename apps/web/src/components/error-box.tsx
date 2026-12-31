import { useState } from "react";
import { CopyButton } from "./icon-button.tsx";

const FRAMES_SHOWN = 3;

interface ErrorBoxProps {
  title: string;
  message: string;
  stack: string;
}

export function ErrorBox({ title, message, stack }: ErrorBoxProps) {
  const [showAll, setShowAll] = useState(false);
  const lines = stack.split("\n").filter((line) => line.trim() !== "");
  // JavaScript and Java repeat the error above its frames.
  const frames = lines[0]?.includes(title) ? lines.slice(1) : lines;
  const hiddenCount = showAll ? 0 : Math.max(frames.length - FRAMES_SHOWN, 0);

  return (
    <div className="group relative border-y border-error-line bg-error-soft px-3.5 pt-2 pb-2.5">
      <p className="wrap-anywhere">
        <span className="font-semibold text-error-ink">{title}</span> {message}
      </p>
      {frames.length > 0 && (
        <div className="mt-1 font-mono text-small leading-4.5 text-muted">
          <pre className="wrap-anywhere whitespace-pre-wrap">
            {frames
              .slice(0, frames.length - hiddenCount)
              .map((frame) => frame.replace(/^\s+at /, "at "))
              .join("\n")}
          </pre>
          {hiddenCount > 0 && (
            <button type="button" onClick={() => setShowAll(true)} className="text-ink underline">
              {hiddenCount} more {hiddenCount === 1 ? "frame" : "frames"}
            </button>
          )}
        </div>
      )}
      <span className="absolute top-1 right-2 bg-error-soft opacity-0 group-hover:opacity-100 focus-within:opacity-100">
        <CopyButton
          text={stack || [title, message].filter(Boolean).join(": ")}
          label="Copy error"
        />
      </span>
    </div>
  );
}
