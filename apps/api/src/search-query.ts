const TERMS = /([^\s="]+)="([^"]*)"|([^\s="]+)=(\S+)|(\S+)/g;

export function parseQuery(query: string) {
  const words: string[] = [];
  const attributes: { key: string; value: string }[] = [];
  for (const [, quotedKey, quotedValue, plainKey, plainValue, word] of query.matchAll(TERMS)) {
    const key = quotedKey ?? plainKey;
    if (key === undefined) {
      words.push(word ?? "");
    } else {
      attributes.push({ key, value: quotedValue ?? plainValue ?? "" });
    }
  }
  return { words, attributes };
}
