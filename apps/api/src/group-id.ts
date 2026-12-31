import { createHash } from "node:crypto";

const ID_LENGTH = 12;

export function groupId(parts: unknown[]) {
  return createHash("sha256").update(JSON.stringify(parts)).digest("hex").slice(0, ID_LENGTH);
}
