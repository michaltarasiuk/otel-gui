import { parseQuery } from "./search-query.ts";

const STORED_VALUES = [
  (json: string) => `"stringValue":${json}}`,
  (json: string) => `"intValue":${json}}`,
  (json: string) => `"boolValue":${json.slice(1, -1)}}`,
  (json: string) => `"doubleValue":${json.slice(1, -1)}}`,
  (json: string) => `"doubleValue":${json}}`,
  (json: string) => `"bytesValue":${json}}`,
];
const ASCII = /^\p{ASCII}*$/u;

export function searchSql(query: string, textColumns: string[]) {
  const { words, attributes } = parseQuery(query);
  const text = textColumns.join(" || char(10) || ");
  return {
    words: words.map((word, i) => {
      const lower = ASCII.test(word) ? "lower" : "unicode_lower";
      return `instr(${lower}(${text}), @word${i}) > 0`;
    }),
    attributes: attributes.map((_, i) => attributeMatches(i)),
    parameters: {
      ...Object.fromEntries(words.map((word, i) => [`word${i}`, word.toLowerCase()])),
      ...Object.assign({}, ...attributes.map(attributeParameters)),
    } as Record<string, unknown>,
  };
}

function attributeMatches(index: number) {
  const isEqual = STORED_VALUES.map((_, i) => `stored LIKE @value${index}_${i} ESCAPE '\\'`);
  const matches = ["attributes", "resource_attributes"].map((column) => {
    const position = `instr(${column}, @key${index})`;
    // LIMIT stops SQLite from inlining the subquery and finding the key again for every LIKE.
    return `EXISTS (
      SELECT 1
      FROM (
        SELECT substr(${column}, ${position} + length(@key${index}), @length${index}) AS stored
        WHERE ${position} > 0
        LIMIT 1
      )
      WHERE ${isEqual.join(" OR ")}
    )`;
  });
  return `(${matches.join(" OR ")})`;
}

function attributeParameters({ key, value }: { key: string; value: string }, index: number) {
  const values = STORED_VALUES.map((toStored) => toStored(JSON.stringify(value)));
  return {
    [`key${index}`]: `"key":${JSON.stringify(key)},"value":{`,
    [`length${index}`]: Math.max(...values.map(({ length }) => length)),
    ...Object.fromEntries(
      values.map((stored, i) => [
        `value${index}_${i}`,
        `${stored.replaceAll(/[%_\\]/g, String.raw`\$&`)}%`,
      ]),
    ),
  };
}
