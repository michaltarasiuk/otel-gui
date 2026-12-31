const MAX_LENGTH = 500;
const MAX_READ_LENGTH = 4000;
const CHANGING_PARTS = new RegExp(
  [
    String.raw`[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}`,
    String.raw`(?<![\w.+-])[\w.+-]+@[\w.-]+`,
    String.raw`"[^"]*"`,
    String.raw`(?<!\w)'[^']*'(?!\w)`,
    String.raw`\b(?=[a-f]*\d)[0-9a-f]{8,}\b`,
    String.raw`\d+(?:\.\d+)*`,
  ].join("|"),
  "gi",
);

export function messagePattern(message: string) {
  return message.slice(0, MAX_READ_LENGTH).replaceAll(CHANGING_PARTS, "*").slice(0, MAX_LENGTH);
}
