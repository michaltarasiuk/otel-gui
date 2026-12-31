import { useState } from "react";
import { fileName, saveFile, traceToJson, withoutSecrets } from "../lib/trace-export.ts";
import type { TraceData } from "../lib/trace-export.ts";
import { IconButton } from "./icon-button.tsx";
import { Modal } from "./modal.tsx";

interface SaveTraceProps {
  name: string;
  trace: TraceData;
}

export function SaveTrace({ name, trace }: SaveTraceProps) {
  const [open, setOpen] = useState(false);
  const [hidesSecrets, setHidesSecrets] = useState(true);
  const traceId = trace.spans[0]?.traceId ?? "";

  function save() {
    const saved = hidesSecrets ? withoutSecrets(trace) : trace;
    saveFile(`${fileName(name, traceId)}.json`, "application/json", traceToJson(saved));
    setOpen(false);
  }

  return (
    <>
      <IconButton icon="download" label="Save the trace to a file" onClick={() => setOpen(true)} />
      <Modal title="Save the trace" open={open} onOpenChange={setOpen}>
        <p className="mt-1 text-muted">
          The file has all {trace.spans.length} spans and {trace.logs.length} logs. Anyone can open
          it here with Import.
        </p>
        <label className="mt-3 flex items-center gap-2">
          <input
            type="checkbox"
            checked={hidesSecrets}
            onChange={(event) => setHidesSecrets(event.target.checked)}
            className="accent-focus"
          />
          Hide passwords, tokens and emails
        </label>
        <p className="mt-1 ps-5.25 text-small text-muted">
          Finds them by name and shape, so look through the file before you send it.
        </p>
        <div className="mt-4 flex justify-end">
          <button
            type="button"
            onClick={save}
            className="h-6.5 cursor-default rounded-md border border-field px-2.25 hover:bg-hover"
          >
            Save as JSON
          </button>
        </div>
      </Modal>
    </>
  );
}
