import type { Database } from "better-sqlite3";
import { listFailures } from "./errors.ts";
import { millisToNanos } from "./histogram.ts";

const HISTORY_MS = 24 * 60 * 60 * 1000;
// Services send spans every few seconds. A caller's failure can arrive before the one that caused it.
const ARRIVAL_MS = 5000;

export function newErrors(db: Database, projectId: string, since: number, now = Date.now()) {
  const recent = Map.groupBy(
    listFailures(db, projectId, { from: since - HISTORY_MS, endedBefore: now - ARRIVAL_MS }),
    ({ id }) => id,
  );
  const firstSeen = db
    .prepare<[string, string], bigint>(
      "SELECT first_seen FROM known_errors WHERE project_id = ? AND error_id = ?",
    )
    .pluck();
  const unknown = [...recent].filter(([id]) => firstSeen.get(projectId, id) === undefined);
  if (unknown.length > 0) {
    const older = new Set(
      listFailures(db, projectId, { to: since - HISTORY_MS }).map(({ id }) => id),
    );
    const remember = db.prepare(`
      INSERT INTO known_errors (project_id, error_id, first_seen) VALUES (?, ?, ?)
    `);
    db.transaction(() => {
      for (const [id, failures] of unknown) {
        const first = failures
          .map(({ endTime }) => endTime)
          .toSorted((a, b) => (a < b ? -1 : 1))[0];
        remember.run(projectId, id, older.has(id) ? 0n : first);
      }
    })();
  }

  return [...recent]
    .filter(([id]) => firstSeen.get(projectId, id)! >= millisToNanos(since))
    .map(([id, [latest]]) => {
      const { type, message, service, name } = latest!;
      return { id, type, message, service, operation: name };
    });
}
