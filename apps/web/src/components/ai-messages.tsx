import type { AiCall, AiMessage, MessagePart } from "../lib/ai-calls.ts";
import { cn } from "../lib/cn.ts";
import { formatCount } from "../lib/format.ts";
import { Empty } from "./details.tsx";
import { CopyButton } from "./icon-button.tsx";

export function AiMessages({ call }: { call: AiCall }) {
  const { messages, answer, model, provider, finishReason } = call;
  const facts = [
    [provider, model].filter(Boolean).join(" "),
    call.inputTokens > 0 && `${formatCount(call.inputTokens)} tokens in`,
    call.cachedTokens > 0 && `${formatCount(call.cachedTokens)} from cache`,
    call.outputTokens > 0 && `${formatCount(call.outputTokens)} tokens out`,
    finishReason && `finish reason ${finishReason}`,
  ].filter(Boolean);

  return (
    <>
      <p className="px-3.5 py-1 text-muted">{facts.join(", ")}</p>
      {messages.length + answer.length === 0 && (
        <Empty>
          The messages weren't recorded. Most instrumentations record them only after you turn it
          on.
        </Empty>
      )}
      {[...messages, ...answer].map((message, index) => (
        <Message key={index} message={message} />
      ))}
    </>
  );
}

function Message({ message: { role, parts } }: { message: AiMessage }) {
  const text = parts.map((part) => part.text).join("\n");
  return (
    <section className="group relative border-t border-grid px-3.5 py-2">
      <h3 className="text-small text-muted">{role}</h3>
      {parts.map((part, index) => (
        <Part key={index} part={part} />
      ))}
      <span className="absolute top-1 inset-e-2 bg-paper opacity-0 group-hover:opacity-100 focus-within:opacity-100">
        <CopyButton text={text} label={`Copy the ${role} message`} />
      </span>
    </section>
  );
}

function Part({ part: { kind, name, text } }: { part: MessagePart }) {
  if (kind === "text") return <p className="wrap-anywhere whitespace-pre-wrap">{text}</p>;

  return (
    <div className="mt-1">
      <p className="text-small text-muted">
        {kind} {name && <span className="font-mono text-ink">{name}</span>}
      </p>
      <pre
        className={cn(
          "mt-0.5 max-h-80 overflow-auto wrap-anywhere whitespace-pre-wrap",
          kind === "reasoning"
            ? "text-muted italic"
            : "rounded-md bg-hover px-2 py-1.5 font-mono text-small",
        )}
      >
        {text}
      </pre>
    </div>
  );
}
