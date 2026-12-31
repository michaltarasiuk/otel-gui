import { renderToStaticMarkup } from "react-dom/server";
import { TraceDocument } from "../components/trace-document.tsx";
import styles from "../styles.css?inline";
import { buildSpanTree } from "./span-tree.ts";
import type { TraceData } from "./trace-export.ts";

const POLICY = "default-src 'none'; style-src 'unsafe-inline'";

export function traceToHtml(name: string, { spans, logs }: TraceData) {
  return `<!doctype html>${renderToStaticMarkup(
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta httpEquiv="Content-Security-Policy" content={POLICY} />
        <meta name="viewport" content="width=device-width" />
        <title>{name}</title>
        <style dangerouslySetInnerHTML={{ __html: styles }} />
      </head>
      <TraceDocument name={name} tree={buildSpanTree(spans)} logs={logs} />
    </html>,
  )}`;
}
