import type { KeyValueJson } from "./gen/opentelemetry/proto/common/v1/common_pb.js";

export function attributeText(attributes: KeyValueJson[] | undefined, key: string) {
  const { value } = attributes?.find((attribute) => attribute.key === key) ?? {};
  return String(Object.values(value ?? {})[0] ?? "");
}
