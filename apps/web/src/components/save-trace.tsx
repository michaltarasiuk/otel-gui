import { hideSecrets } from "@otel-gui/api/hide-secrets";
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

  const saved = () => (hidesSecrets ? withoutSecrets(trace) : trace);

  function saveJson() {
    saveFile(
      `${fileName(hidesSecrets ? hideSecrets(name) : name, traceId)}.json`,
      "application/json",
      traceToJson(saved()),
    );
    setOpen(false);
  }

  async function saveHtml() {
    const { traceToHtml } = await import("../lib/trace-html.tsx");
    const title = hidesSecrets ? hideSecrets(name) : name;
    saveFile(`${fileName(title, traceId)}.html`, "text/html", traceToHtml(title, saved()));
    setOpen(false);
  }

  return (
    <>
      <IconButton icon="download" label="Save the trace to a file" onClick={() => setOpen(true)} />
      <Modal title="Save the trace" open={open} onOpenChange={setOpen}>
        <p className="mt-1 text-muted">
          The file has all {trace.spans.length} spans and {trace.logs.length} logs. HTML opens in
          any browser. JSON opens here with Import.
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
        <div className="mt-4 flex justify-end gap-1.5">
          <button
            type="button"
            onClick={() => void saveHtml()}
            className="h-6.5 cursor-default rounded-md border border-field px-2.25 hover:bg-hover"
          >
            Save as HTML
          </button>
          <button
            type="button"
            onClick={saveJson}
            className="h-6.5 cursor-default rounded-md border border-field px-2.25 hover:bg-hover"
          >
            Save as JSON
          </button>
        </div>
      </Modal>
    </>
  );
}
