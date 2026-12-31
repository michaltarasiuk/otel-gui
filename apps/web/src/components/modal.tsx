import {
  Dialog,
  DialogBackdrop,
  DialogClose,
  DialogContent,
  DialogTitle,
} from "@ui-sdk/react/dialog";
import type { ReactNode } from "react";
import { Icon } from "./icon.tsx";

interface ModalProps {
  title: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children: ReactNode;
}

export function Modal({ title, open, onOpenChange, children }: ModalProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogBackdrop className="fixed inset-0 bg-black/30 transition-opacity duration-200 ease-out data-ending-style:opacity-0 data-starting-style:opacity-0" />
      <DialogContent className="popup fixed inset-0 m-auto h-fit max-h-dvh w-96 max-w-full overflow-auto smooth-corners rounded-3xl border border-line bg-paper p-5 text-ui text-ink shadow-lg duration-200">
        <div className="flex items-center justify-between">
          <DialogTitle className="text-sm font-semibold">{title}</DialogTitle>
          <DialogClose
            aria-label="Close"
            className="flex size-6.5 items-center justify-center rounded-md text-muted hover:bg-ink/6 hover:text-ink"
          >
            <Icon name="close" />
          </DialogClose>
        </div>
        {children}
      </DialogContent>
    </Dialog>
  );
}
