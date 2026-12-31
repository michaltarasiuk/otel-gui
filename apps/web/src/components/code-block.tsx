import { Fragment } from "react";
import { highlight } from "../lib/highlight.ts";
import type { CodeLanguage } from "../lib/setup-guides.ts";
import { CopyButton } from "./icon-button.tsx";

interface CodeBlockProps {
  code: string;
  language?: CodeLanguage;
  label: string;
}

export function CodeBlock({ code, language, label }: CodeBlockProps) {
  return (
    <div className="relative rounded-md border border-line bg-chrome">
      <pre className="overflow-x-auto py-2 ps-3 pe-10 font-mono text-small leading-5 text-ink">
        {language ? <Highlighted code={code} language={language} /> : code}
      </pre>
      <span className="absolute top-1 inset-e-1 rounded-md bg-chrome">
        <CopyButton text={code} label={label} />
      </span>
    </div>
  );
}

function Highlighted({ code, language }: { code: string; language: CodeLanguage }) {
  return highlight(code, language).map((line, index) => (
    <Fragment key={index}>
      {index > 0 && "\n"}
      {line.map(({ content, offset, htmlStyle }) => (
        <span key={offset} style={htmlStyle}>
          {content}
        </span>
      ))}
    </Fragment>
  ));
}
