import type { Span } from "./queries.ts";

export type Attribute = Span["attributes"][number];
export type SpanEvent = Span["events"][number];
type AttributeValue = NonNullable<Attribute["value"]>;

const STATUS_ERROR = 2;
const MAX_SEARCHED_LENGTH = 1000;

export function formatAttribute(value: AttributeValue | undefined): string {
  if (value?.arrayValue) {
    return `[${(value.arrayValue.values ?? []).map(formatAttribute).join(", ")}]`;
  } else if (value?.kvlistValue) {
    const entries = value.kvlistValue.values ?? [];
    return `{${entries.map((entry) => `${entry.key}: ${formatAttribute(entry.value)}`).join(", ")}}`;
  } else {
    return String(Object.values(value ?? {})[0] ?? "");
  }
}

export function attributeQuery({ key = "", value }: Attribute) {
  return value?.arrayValue || value?.kvlistValue
    ? null
    : attributeTerm(key, formatAttribute(value));
}

export function attributeTerm(key: string, text: string) {
  const isSearchable = !/[\s="]/.test(key) && text.length <= MAX_SEARCHED_LENGTH;
  return isSearchable ? `${key}=${text === "" || /[\s"]/.test(text) ? quote(text) : text}` : null;
}

export function wordTerm(text: string) {
  if (text.length > MAX_SEARCHED_LENGTH) return null;
  return /[\s="]/.test(text) ? quote(text) : text;
}

function quote(text: string) {
  return `"${text.replaceAll(/["\\]/g, String.raw`\$&`)}"`;
}

export function errorLabel({ statusCode, attributes, events }: Span) {
  if (statusCode !== STATUS_ERROR) return null;

  const exception = events.find(isException);
  return (
    findAttribute(attributes, "error.type") ||
    findAttribute(exception?.attributes, "exception.type") ||
    findAttribute(attributes, "http.response.status_code") ||
    "error"
  );
}

export function isException({ name }: SpanEvent) {
  return name === "exception";
}

export function findAttribute(attributes: Attribute[] = [], key: string) {
  return formatAttribute(attributes.find((attribute) => attribute.key === key)?.value);
}
