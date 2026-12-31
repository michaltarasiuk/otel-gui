const TERMS = /(?:([^\s="]+)=)?(?:"((?:[^"\\]|\\.)*)"|(\S+))/gs;

export function parseQuery(query: string) {
  const words: string[] = [];
  const attributes: { key: string; value: string }[] = [];
  for (const [, key, quoted, plain = ""] of query.matchAll(TERMS)) {
    const value = quoted?.replaceAll(/\\(.)/gs, "$1") ?? plain;
    if (key === undefined) {
      words.push(value);
    } else {
      attributes.push({ key, value });
    }
  }
  return { words, attributes };
}
