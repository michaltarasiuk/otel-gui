import type { getSpans } from "./db.ts";
import type { AnyValueJson, KeyValueJson } from "./gen/opentelemetry/proto/common/v1/common_pb.js";
import type { listLogs } from "./log-store.ts";

type Span = ReturnType<typeof getSpans>[number];
type Log = ReturnType<typeof listLogs>[number];

const HIDDEN = "[hidden]";
const HEADER_NAME = "authorization|cookie";
const SECRET_NAME = `${HEADER_NAME}|passw(?:or)?d|\\bpwd|passphrase|secret|token(?!s)|api[-_.]?key|access[-_.]?key|private[-_.]?key|credential`;
const SECRET_KEY = new RegExp(SECRET_NAME, "i");
const ASSIGNMENT = String.raw`[\w-]{0,40}\\*["']?\s*[=:]\s*`;
const QUOTED_VALUES = new RegExp(
  String.raw`((?:${SECRET_NAME})${ASSIGNMENT}\[?(\\*["']))(?:(?!\2)(?:\\[^]|[^]))+`,
  "gi",
);
const HEADER_VALUES = new RegExp(
  String.raw`((?:${HEADER_NAME})${ASSIGNMENT})[^\s"'\\][^\r\n"']*`,
  "gi",
);
const PLAIN_VALUES = new RegExp(
  String.raw`((?:${SECRET_NAME})${ASSIGNMENT})[^\s"'&,;\\][^\s"'&,;]*`,
  "gi",
);
const SECRET_TEXTS = [
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[^]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g,
  /\b(?:bearer|basic)\s+[\w.~+/=-]{8,}/gi,
  /(?<![\w-])eyJ[\w-]+\.[\w-]+\.[\w-]*/g,
  /\b(?:[spr]k[-_]|gh[opsur]_|github_pat_|xox[a-z]-)[\w-]{16,}/g,
  /\bAKIA[0-9A-Z]{16}\b/g,
  /(?<=:\/\/)[^\s/@]+(?=@)/g,
  /(?<![\w.+-])[\w.+-]+(?:@|%40)[\w-]+(?:\.[\w-]+)+/gi,
];

export function hideSecrets(text: string) {
  return SECRET_TEXTS.reduce((hidden, pattern) => hidden.replaceAll(pattern, HIDDEN), text)
    .replaceAll(QUOTED_VALUES, `$1${HIDDEN}`)
    .replaceAll(HEADER_VALUES, `$1${HIDDEN}`)
    .replaceAll(PLAIN_VALUES, `$1${HIDDEN}`);
}

export function hideSecretsIn(value: unknown): unknown {
  if (typeof value === "string") {
    return hideSecrets(value);
  } else if (Array.isArray(value)) {
    return value.map(hideSecretsIn);
  } else if (typeof value === "object" && value !== null) {
    return Object.fromEntries(
      Object.entries(value).map(([key, inner]) => [
        key,
        SECRET_KEY.test(key) ? HIDDEN : hideSecretsIn(inner),
      ]),
    );
  } else {
    return value;
  }
}

export function hideSpanSecrets(span: Span): Span {
  return {
    ...span,
    name: hideSecrets(span.name),
    statusMessage: hideSecrets(span.statusMessage),
    attributes: hideAttributes(span.attributes),
    resourceAttributes: hideAttributes(span.resourceAttributes),
    events: span.events.map((event) => ({
      ...event,
      attributes: hideAttributes(event.attributes),
    })),
    links: span.links.map((link) => ({ ...link, attributes: hideAttributes(link.attributes) })),
  };
}

export function hideLogSecrets(log: Log): Log {
  return {
    ...log,
    body: hideSecrets(log.body),
    attributes: hideAttributes(log.attributes),
    resourceAttributes: hideAttributes(log.resourceAttributes),
  };
}

function hideAttributes(attributes: KeyValueJson[] = []): KeyValueJson[] {
  return attributes.map(({ key = "", value }) => ({
    key,
    value: SECRET_KEY.test(key) ? { stringValue: HIDDEN } : hideValue(value),
  }));
}

function hideValue(value: AnyValueJson = {}): AnyValueJson {
  if (value.stringValue !== undefined) {
    return { stringValue: hideSecrets(value.stringValue) };
  } else if (value.arrayValue) {
    return { arrayValue: { values: value.arrayValue.values?.map(hideValue) } };
  } else if (value.kvlistValue) {
    return { kvlistValue: { values: hideAttributes(value.kvlistValue.values) } };
  } else {
    return value;
  }
}
