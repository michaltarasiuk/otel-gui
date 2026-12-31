import type { Database } from "better-sqlite3";
import { listErrors } from "./errors.ts";
import { millisToNanos } from "./histogram.ts";

const HISTORY_MS = 24 * 60 * 60 * 1000;
// Services send spans every few seconds. A caller's failure can arrive before the one that caused it.
const ARRIVAL_MS = 5000;

export function newErrors(db: Database, projectId: string, since: number, now = Date.now()) {
  const errors =
    listErrors(db, projectId, { from: since - HISTORY_MS, endedBefore: now - ARRIVAL_MS })
      ?.errors ?? [];
  const remember = db.prepare(`
    INSERT OR IGNORE INTO known_errors (project_id, error_id, first_seen) VALUES (?, ?, ?)
  `);
  db.transaction(() => {
    for (const { id, firstSeen } of errors) remember.run(projectId, id, BigInt(firstSeen));
  })();

  const found = new Set(
    db
      .prepare<[string, bigint], string>(
        "SELECT error_id FROM known_errors WHERE project_id = ? AND first_seen >= ?",
      )
      .pluck()
      .all(projectId, millisToNanos(since)),
  );
  return errors
    .filter(({ id }) => found.has(id))
    .map(({ id, type, message, service, operation }) => ({
      id,
      type,
      message,
      service,
      operation,
    }));
}
