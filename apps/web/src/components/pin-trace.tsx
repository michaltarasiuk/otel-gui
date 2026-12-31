import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@ui-sdk/react/popover";
import { useState } from "react";
import { api } from "../lib/api.ts";
import { cn } from "../lib/cn.ts";
import { pinsQuery } from "../lib/queries.ts";
import { Icon } from "./icon.tsx";
import { Field } from "./toolbar.tsx";

const MAX_NOTE_LENGTH = 500;

export function PinTrace({ traceId }: { traceId: string }) {
  const { data: pins } = useQuery(pinsQuery());
  const [open, setOpen] = useState(false);
  const note = pins?.[traceId];
  const isPinned = note !== undefined;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        disabled={!pins}
        aria-label={isPinned ? "Pinned" : "Pin the trace"}
        title={isPinned ? note || "Pinned" : "Pin the trace"}
        className={cn(
          "flex size-6.5 shrink-0 items-center justify-center rounded-md hover:bg-ink/6 hover:text-ink",
          isPinned ? "bg-selected text-ink" : "text-muted",
        )}
      >
        <Icon name="pin" />
      </PopoverTrigger>
      <PopoverContent
        align="end"
        sideOffset={4}
        className="popup z-30 w-80 smooth-corners rounded-2xl border border-line bg-paper p-4 text-ui text-ink shadow-lg"
      >
        <PinForm traceId={traceId} savedNote={note} onSaved={() => setOpen(false)} />
      </PopoverContent>
    </Popover>
  );
}

interface PinFormProps {
  traceId: string;
  savedNote?: string;
  onSaved: () => void;
}

function PinForm({ traceId, savedNote, onSaved }: PinFormProps) {
  const queryClient = useQueryClient();
  const [note, setNote] = useState(savedNote ?? "");
  const param = { traceId };
  const save = useMutation({
    mutationFn: async (isPinned: boolean) => {
      const pin = api.traces[":traceId"].pin;
      const res = isPinned
        ? await pin.$put({ param, json: { note: note.trim() } })
        : await pin.$delete({ param });
      if (!res.ok) throw new Error(`API responded with ${res.status}`);
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["pins"] });
      onSaved();
    },
  });

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        save.mutate(true);
      }}
    >
      <PopoverTitle className="font-semibold">
        {savedNote === undefined ? "Pin the trace" : "Pinned"}
      </PopoverTitle>
      <p className="mt-0.5 text-muted">Clear and automatic cleaning keep it with its logs.</p>
      <Field className="mt-2.5">
        <input
          autoFocus
          aria-label="Note"
          placeholder="Note, if you want one"
          maxLength={MAX_NOTE_LENGTH}
          value={note}
          onChange={(event) => setNote(event.target.value)}
          className="min-w-0 flex-1 bg-transparent text-ink outline-none"
        />
      </Field>
      <div className="mt-2.5 flex items-center justify-end gap-1.5">
        {save.isError && (
          <span className="me-auto text-error-ink">Couldn't save it. Try again.</span>
        )}
        {savedNote !== undefined && (
          <button
            type="button"
            disabled={save.isPending}
            onClick={() => save.mutate(false)}
            className="h-6.5 cursor-default rounded-md px-2.25 hover:bg-hover"
          >
            Unpin
          </button>
        )}
        <button
          type="submit"
          disabled={save.isPending}
          className="h-6.5 cursor-default rounded-md border border-field px-2.25 hover:bg-hover"
        >
          {savedNote === undefined ? "Pin" : "Save"}
        </button>
      </div>
    </form>
  );
}
