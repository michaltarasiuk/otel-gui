import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { importTraces } from "../lib/trace-export.ts";
import { IconButton } from "./icon-button.tsx";
import { Modal } from "./modal.tsx";

export function ImportTraces() {
  const input = useRef<HTMLInputElement>(null);
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [hasFailed, setHasFailed] = useState(false);
  const load = useMutation({
    mutationFn: async (file: File) => importTraces(await file.text()),
    onSuccess: async ([traceId, ...others]) => {
      await queryClient.invalidateQueries();
      if (traceId !== undefined && others.length === 0) {
        await navigate({ to: "/traces/$traceId", params: { traceId } });
      }
    },
    onError: () => setHasFailed(true),
  });

  const handleDrop = useEffectEvent((event: DragEvent) => {
    const file = event.dataTransfer?.files[0];
    if (!file) return;
    event.preventDefault();
    load.mutate(file);
  });

  useEffect(() => {
    const allowDrop = (event: DragEvent) => event.preventDefault();
    const drop = (event: DragEvent) => handleDrop(event);
    window.addEventListener("dragover", allowDrop);
    window.addEventListener("drop", drop);
    return () => {
      window.removeEventListener("dragover", allowDrop);
      window.removeEventListener("drop", drop);
    };
  }, []);

  return (
    <>
      <IconButton
        icon="upload"
        label="Import traces from a file, or drop it on this page"
        onClick={() => input.current?.click()}
        isPending={load.isPending}
      />
      <input
        ref={input}
        type="file"
        aria-label="File with traces"
        accept=".json,.jsonl,application/json"
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) load.mutate(file);
        }}
      />
      <Modal title="Couldn't import the file" open={hasFailed} onOpenChange={setHasFailed}>
        <p className="mt-1 wrap-anywhere text-muted">{load.error?.message}</p>
      </Modal>
    </>
  );
}
