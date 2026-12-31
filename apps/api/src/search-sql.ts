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
  const indexes = STORED_VALUES.map((_, i) => `${index}_${i}`);
  const isFirst = indexes.map((i) => `rest LIKE @value${i} ESCAPE '\\'`).join(" OR ");
  const isLater = indexes.map((i) => `rest LIKE @later${i} ESCAPE '\\'`).join(" OR ");
  const matches = ["attributes", "resource_attributes"].map((column) => {
    const position = `instr(${column}, @key${index})`;
    // LIMIT stops SQLite from inlining the subquery and finding the key again for every LIKE.
    return `EXISTS (
      SELECT 1
      FROM (
        SELECT substr(${column}, ${position} + length(@key${index})) AS rest
        WHERE ${position} > 0
        LIMIT 1
      )
      WHERE ${isFirst} OR (instr(rest, @key${index}) > 0 AND (${isLater}))
    )`;
  });
  return `(${matches.join(" OR ")})`;
}

function attributeParameters({ key, value }: { key: string; value: string }, index: number) {
  const storedKey = `"key":${JSON.stringify(key)},"value":{`;
  const values = STORED_VALUES.map((toStored) => toStored(JSON.stringify(value)));
  return {
    [`key${index}`]: storedKey,
    ...Object.fromEntries(
      values.flatMap((stored, i) => [
        [`value${index}_${i}`, `${escapeLike(stored)}%`],
        [`later${index}_${i}`, `%${escapeLike(storedKey + stored)}%`],
      ]),
    ),
  };
}

function escapeLike(text: string) {
  return text.replaceAll(/[%_\\]/g, String.raw`\$&`);
}
