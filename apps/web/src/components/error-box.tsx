import { hideSecrets } from "@otel-gui/api/hide-secrets";
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@ui-sdk/react/popover";
import { useState } from "react";
import {
  EDITORS,
  editorUrl,
  findLocation,
  readEditorSettings,
  writeEditorSettings,
} from "../lib/editor.ts";
import type { EditorName, EditorSettings } from "../lib/editor.ts";
import { CopyButton } from "./icon-button.tsx";
import { Field } from "./toolbar.tsx";

const FRAMES_SHOWN = 3;

interface ErrorBoxProps {
  title: string;
  message: string;
  stack: string;
}

export function ErrorBox({ title, message, stack }: ErrorBoxProps) {
  const [showAll, setShowAll] = useState(false);
  const [settings, setSettings] = useState(readEditorSettings);
  const [isChoosing, setIsChoosing] = useState(false);
  const lines = stack.split("\n").filter((line) => line.trim() !== "");
  // JavaScript and Java repeat the error above its frames.
  const frames = lines[0]?.includes(title) ? lines.slice(1) : lines;
  const hiddenCount = showAll ? 0 : Math.max(frames.length - FRAMES_SHOWN, 0);

  function changeSettings(changed: EditorSettings) {
    setSettings(changed);
    writeEditorSettings(changed);
  }

  return (
    <div className="group relative border-y border-error-line bg-error-soft px-3.5 pt-2 pb-2.5">
      <p className="wrap-anywhere">
        <span className="font-semibold text-error-ink">{title}</span> {message}
      </p>
      {frames.length > 0 && (
        <div className="mt-1 text-small leading-4.5 text-muted">
          <ol className="font-mono wrap-anywhere whitespace-pre-wrap">
            {frames.slice(0, frames.length - hiddenCount).map((frame, index) => (
              <Frame
                key={index}
                text={frame.replace(/^\s+at /, "at ")}
                settings={settings}
                onFolderNeeded={() => setIsChoosing(true)}
              />
            ))}
          </ol>
          <div className="flex gap-3">
            {hiddenCount > 0 && (
              <button type="button" onClick={() => setShowAll(true)} className="text-ink underline">
                {hiddenCount} more {hiddenCount === 1 ? "frame" : "frames"}
              </button>
            )}
            {frames.some(findLocation) && (
              <EditorChoice
                settings={settings}
                onSettingsChange={changeSettings}
                open={isChoosing}
                onOpenChange={setIsChoosing}
              />
            )}
          </div>
        </div>
      )}
      <span className="absolute top-1 inset-e-2 bg-error-soft opacity-0 group-hover:opacity-100 focus-within:opacity-100">
        <CopyButton
          text={hideSecrets(stack || [title, message].filter(Boolean).join(": "))}
          label="Copy error, without secrets"
        />
      </span>
    </div>
  );
}

interface FrameProps {
  text: string;
  settings: EditorSettings;
  onFolderNeeded: () => void;
}

function Frame({ text, settings, onFolderNeeded }: FrameProps) {
  const location = findLocation(text);
  if (!location) return <li>{text}</li>;

  const url = editorUrl(location, settings);
  const { label } = EDITORS[settings.editor];
  const place = text.slice(text.indexOf(location.path)).replace(/\)$/, "");
  const start = text.indexOf(place);
  return (
    <li>
      {text.slice(0, start)}
      {url ? (
        <a href={url} title={`Open in ${label}`} className="hover:text-ink hover:underline">
          {place}
        </a>
      ) : (
        <button
          type="button"
          title={`Open in ${label}`}
          onClick={onFolderNeeded}
          className="cursor-pointer text-start hover:text-ink hover:underline"
        >
          {place}
        </button>
      )}
      {text.slice(start + place.length)}
    </li>
  );
}

interface EditorChoiceProps {
  settings: EditorSettings;
  onSettingsChange: (settings: EditorSettings) => void;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

function EditorChoice({ settings, onSettingsChange, open, onOpenChange }: EditorChoiceProps) {
  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger className="text-ink underline">
        Opens in {EDITORS[settings.editor].label}
      </PopoverTrigger>
      <PopoverContent
        align="start"
        sideOffset={4}
        className="popup z-30 w-80 smooth-corners rounded-2xl border border-line bg-paper p-4 text-ui text-ink shadow-lg"
      >
        <PopoverTitle className="font-semibold">Open files from errors</PopoverTitle>
        <Field className="mt-2">
          Editor
          <select
            value={settings.editor}
            onChange={(event) =>
              onSettingsChange({ ...settings, editor: event.target.value as EditorName })
            }
            className="flex-1 bg-transparent text-ink outline-none"
          >
            {Object.entries(EDITORS).map(([name, { label }]) => (
              <option key={name} value={name}>
                {label}
              </option>
            ))}
          </select>
        </Field>
        <Field className="mt-1.5">
          Folder
          <input
            placeholder="/Users/me/shop"
            value={settings.folder}
            onChange={(event) => onSettingsChange({ ...settings, folder: event.target.value })}
            className="min-w-0 flex-1 bg-transparent font-mono text-small text-ink outline-none"
          />
        </Field>
        <p className="mt-1.5 text-small text-muted">
          Paths like src/server.ts are looked up in this folder.
        </p>
      </PopoverContent>
    </Popover>
  );
}
