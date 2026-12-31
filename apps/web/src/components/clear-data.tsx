import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { api } from "../lib/api.ts";
import { forgetServices } from "../lib/services.ts";
import { Modal } from "./modal.tsx";

export function ClearData({ onCleared }: { onCleared: () => void }) {
  const [open, setOpen] = useState(false);
  const queryClient = useQueryClient();
  const clear = useMutation({
    mutationFn: async () => {
      const res = await api.data.$delete();
      if (!res.ok) throw new Error(`API responded with ${res.status}`);
    },
    onSuccess: async () => {
      forgetServices();
      onCleared();
      await queryClient.invalidateQueries();
      setOpen(false);
    },
  });

  function changeOpen(isOpen: boolean) {
    if (isOpen) clear.reset();
    setOpen(isOpen);
  }

  return (
    <>
      <button
        type="button"
        onClick={() => changeOpen(true)}
        className="h-6.5 cursor-default rounded-md px-2.25 hover:bg-hover"
      >
        Clear
      </button>
      <Modal title="Delete all data?" open={open} onOpenChange={changeOpen}>
        <p className="mt-1 text-muted">
          This deletes every stored trace, log and metric, including those your filters hide. Pinned
          traces and their logs stay. You can't undo it.
        </p>
        <div className="mt-4 flex items-center gap-1.5">
          {clear.isError && (
            <span className="text-error-ink">Couldn't delete them. Try again.</span>
          )}
          <button
            type="button"
            onClick={() => changeOpen(false)}
            className="ml-auto h-6.5 cursor-default rounded-md border border-field px-2.25 hover:bg-hover"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={clear.isPending}
            onClick={() => clear.mutate()}
            className="h-6.5 cursor-default rounded-md border border-error bg-error-fill px-2.25 font-medium text-error-ink disabled:opacity-40"
          >
            Delete all
          </button>
        </div>
      </Modal>
    </>
  );
}
