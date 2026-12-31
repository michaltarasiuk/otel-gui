import { findAttribute } from "./attributes.ts";
import type { Span } from "./queries.ts";

const HEADER_PREFIX = "http.request.header.";
const HIDDEN_HEADERS = new Set(["host", "content-length", "connection"]);

export function curlCommand({ attributes }: Pick<Span, "attributes">) {
  const find = (...keys: string[]) =>
    keys.map((key) => findAttribute(attributes, key)).find((value) => value !== "") ?? "";
  const method = find("http.request.method", "http.method");
  const url = find("url.full", "http.url") || serverUrl(find);
  if (method === "" || url === "") return null;

  const headers = attributes
    .filter(({ key = "" }) => key.startsWith(HEADER_PREFIX))
    .map(({ key = "", value }) => ({
      name: key.slice(HEADER_PREFIX.length),
      values: value?.arrayValue?.values?.map((item) => item.stringValue ?? "") ?? [
        findAttribute(attributes, key),
      ],
    }))
    .filter(({ name }) => !HIDDEN_HEADERS.has(name));

  return [
    `curl --globoff ${method === "HEAD" ? "--head" : `-X ${quote(method)}`} ${quote(url)}`,
    ...headers.flatMap(({ name, values }) =>
      values.map((value) => `-H ${quote(`${name}: ${value}`)}`),
    ),
  ].join(" \\\n  ");
}

function serverUrl(find: (...keys: string[]) => string) {
  const host = find("server.address", "net.host.name");
  const path = find("url.path", "http.target");
  if (host === "" || path === "") return "";

  const port = find("server.port", "net.host.port");
  const query = find("url.query");
  const address = port === "" ? host : `${host}:${port}`;
  return `${find("url.scheme", "http.scheme") || "http"}://${address}${path}${query && `?${query}`}`;
}

function quote(text: string) {
  return /^[\w@%+=:,./-]+$/.test(text) ? text : `'${text.replaceAll("'", String.raw`'\''`)}'`;
}
