import { CopyButton } from "./icon-button.tsx";

export function CodeBlock({ code, label }: { code: string; label: string }) {
  return (
    <div className="relative rounded-md border border-line bg-chrome">
      <pre className="overflow-x-auto py-2 ps-3 pe-10 font-mono text-small leading-5 text-ink">
        {code}
      </pre>
      <span className="absolute top-1 inset-e-1 rounded-md bg-chrome">
        <CopyButton text={code} label={label} />
      </span>
    </div>
  );
}
