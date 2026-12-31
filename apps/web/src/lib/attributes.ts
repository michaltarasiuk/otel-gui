import type { Span } from "./queries.ts";

type Attribute = Span["attributes"][number];
type AttributeValue = NonNullable<Attribute["value"]>;

const STATUS_ERROR = 2;

export function formatAttribute(value: AttributeValue | undefined): string {
  if (value?.arrayValue) {
    return `[${(value.arrayValue.values ?? []).map(formatAttribute).join(", ")}]`;
  } else if (value?.kvlistValue) {
    const entries = value.kvlistValue.values ?? [];
    return `{${entries.map((entry) => `${entry.key}: ${formatAttribute(entry.value)}`).join(", ")}}`;
  } else {
    // Each value has one field, named after its type, such as `stringValue`.
    return String(Object.values(value ?? {})[0] ?? "");
  }
}

/** A short reason for a failed span, or null for a span that didn't fail. */
export function errorLabel({ statusCode, attributes, events }: Span) {
  if (statusCode !== STATUS_ERROR) return null;

  const exception = events.find(({ name }) => name === "exception");
  const reason =
    find(attributes, "error.type") ??
    find(exception?.attributes ?? [], "exception.type") ??
    find(attributes, "http.response.status_code");
  return reason ? formatAttribute(reason) : "error";
}

function find(attributes: Attribute[], key: string) {
  return attributes.find((attribute) => attribute.key === key)?.value;
}
