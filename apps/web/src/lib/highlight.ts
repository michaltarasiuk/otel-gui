import { createHighlighterCoreSync } from "shiki/core";
import { createJavaScriptRegexEngine } from "shiki/engine/javascript";
import go from "shiki/langs/go.mjs";
import javascript from "shiki/langs/javascript.mjs";
import dark from "shiki/themes/github-dark-default.mjs";
import light from "shiki/themes/github-light-default.mjs";
import type { CodeLanguage } from "./setup-guides.ts";

const HIGHLIGHTER = createHighlighterCoreSync({
  engine: createJavaScriptRegexEngine(),
  langs: [go, javascript],
  themes: [light, dark],
});

export function highlight(code: string, language: CodeLanguage) {
  return HIGHLIGHTER.codeToTokens(code, {
    lang: language,
    themes: { light, dark },
    defaultColor: "light-dark()",
  }).tokens;
}
