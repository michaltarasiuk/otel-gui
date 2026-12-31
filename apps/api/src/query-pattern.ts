const MAX_LENGTH = 1000;
const MAX_READ_LENGTH = 8000;
const COMMENTS = /\/\*.*?\*\//gs;
const VALUES =
  /'(?:\\[^]|''|[^'\\])*(?:'|\\?$)|%s\b|%\(\w+\)s|[$@]\w*\d\b|(?<![\w:]):[a-z_]\w*|(?<![\w$])\d+(?:\.\d+)*\b/gi;
const DOUBLE_QUOTED = /"(?:\\[^]|""|[^"\\])*(?:"|\\?$)/g;
const DOUBLE_QUOTED_VALUES = new Set(["mysql", "mariadb"]);
const REPEATED_VALUES = /\?(?:\s*,\s*\?)+/g;
const REPEATED_ROWS = /\(\?\)(?:\s*,\s*\(\?\))+/g;

export function queryPattern(query: string, system = "") {
  const read = query.slice(0, MAX_READ_LENGTH).replaceAll(COMMENTS, " ").replaceAll(VALUES, "?");
  return (DOUBLE_QUOTED_VALUES.has(system) ? read.replaceAll(DOUBLE_QUOTED, "?") : read)
    .replaceAll(REPEATED_VALUES, "?")
    .replaceAll(REPEATED_ROWS, "(?)")
    .replaceAll(/\s+/g, " ")
    .trim()
    .slice(0, MAX_LENGTH);
}
