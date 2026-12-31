const MAX_LENGTH = 1000;
const MAX_READ_LENGTH = 8000;
const COMMENTS = /\/\*.*?\*\//gs;
const VALUES = /'(?:[^']|'')*'|\$\d+\b|(?<![\w$])\d+(?:\.\d+)*\b/g;
const REPEATED_VALUES = /\?(?:\s*,\s*\?)+/g;
const REPEATED_ROWS = /\(\?\)(?:\s*,\s*\(\?\))+/g;

export function queryPattern(query: string) {
  return query
    .slice(0, MAX_READ_LENGTH)
    .replaceAll(COMMENTS, " ")
    .replaceAll(VALUES, "?")
    .replaceAll(REPEATED_VALUES, "?")
    .replaceAll(REPEATED_ROWS, "(?)")
    .replaceAll(/\s+/g, " ")
    .trim()
    .slice(0, MAX_LENGTH);
}
