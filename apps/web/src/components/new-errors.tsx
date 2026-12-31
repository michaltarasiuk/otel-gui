import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import {
  Toast,
  ToastAction,
  ToastClose,
  ToastDescription,
  ToastRegion,
  ToastTitle,
  toast,
} from "@ui-sdk/react/toast";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { newErrorsQuery } from "../lib/queries.ts";
import type { NewError } from "../lib/queries.ts";
import { Icon } from "./icon.tsx";
import { ToolbarToggle } from "./toolbar.tsx";

const MAX_SEPARATE = 3;
const SHOWN_MS = 15_000;

interface Notice {
  title: string;
  description: string;
  error?: string;
}

export function NewErrors() {
  const navigate = useNavigate();
  const [openedAt] = useState(Date.now);
  const { data: errors } = useQuery(newErrorsQuery(openedAt));
  const reported = useRef(new Set<string>());

  const report = useEffectEvent((found: NewError[]) => {
    const unreported = found.filter(({ id }) => !reported.current.has(id));
    for (const { id } of unreported) reported.current.add(id);
    for (const notice of noticesOf(unreported)) show(notice);
  });

  useEffect(() => {
    if (errors) report(errors);
  }, [errors]);

  function show({ title, description, error }: Notice) {
    const open = () => void navigate({ to: "/errors", search: { error } });
    toast.error(title, {
      description,
      duration: SHOWN_MS,
      action: { label: "Open", onAction: open },
    });
    if (document.hidden && canNotify()) {
      const notification = new Notification(title, { body: description });
      notification.addEventListener("click", () => {
        window.focus();
        open();
      });
    }
  }

  return (
    <ToastRegion
      side="bottom"
      align="end"
      expanded
      className="fixed inset-e-3 bottom-9.5 z-40 w-96 max-w-full"
    >
      {() => (
        <Toast className="toast flex items-start not-first:mt-2 gap-2 smooth-corners rounded-2xl border border-error-line bg-paper p-3 text-ui text-ink shadow-lg">
          <div className="min-w-0 flex-1">
            <ToastTitle className="truncate font-semibold text-error-ink" />
            <ToastDescription className="line-clamp-2 wrap-anywhere" />
          </div>
          <ToastAction className="h-6.5 cursor-default rounded-md border border-field px-2.25 hover:bg-hover" />
          <ToastClose
            aria-label="Close"
            className="flex size-6.5 items-center justify-center rounded-md text-muted hover:bg-ink/6 hover:text-ink"
          >
            <Icon name="close" />
          </ToastClose>
        </Toast>
      )}
    </ToastRegion>
  );
}

export function NotifyToggle() {
  const [isAllowed, setIsAllowed] = useState(canNotify);
  if (isAllowed || !("Notification" in window) || Notification.permission === "denied") return null;

  return (
    <ToolbarToggle
      pressed={false}
      onPressedChange={() =>
        void Notification.requestPermission().then(() => setIsAllowed(canNotify()))
      }
      title="Get a system notification about a new error when this tab is in the background"
    >
      Notify me
    </ToolbarToggle>
  );
}

function canNotify() {
  return "Notification" in window && Notification.permission === "granted";
}

function noticesOf(errors: NewError[]): Notice[] {
  if (errors.length > MAX_SEPARATE) {
    return [
      {
        title: `${errors.length} new errors`,
        description: `In ${[...new Set(errors.map(({ service }) => service))].join(", ")}`,
      },
    ];
  }
  return errors.map(({ id, type, message, service, operation }) => ({
    title: `New error in ${service}`,
    description: `${type}: ${message || operation}`,
    error: id,
  }));
}
