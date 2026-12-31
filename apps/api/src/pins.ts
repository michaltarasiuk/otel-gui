import type { Database } from "better-sqlite3";

export const IS_PINNED = `trace_id IN (
  SELECT trace_id FROM pinned_traces WHERE project_id = @projectId
)`;

export function listPins(db: Database, projectId: string) {
  return db
    .prepare<[string], { traceId: string; note: string }>(
      "SELECT trace_id AS traceId, note FROM pinned_traces WHERE project_id = ?",
    )
    .all(projectId);
}

export function pinTrace(db: Database, projectId: string, traceId: string, note: string) {
  db.prepare(`
    INSERT INTO pinned_traces (project_id, trace_id, note) VALUES (?, ?, ?)
    ON CONFLICT (project_id, trace_id) DO UPDATE SET note = excluded.note
  `).run(projectId, traceId, note);
}

export function unpinTrace(db: Database, projectId: string, traceId: string) {
  db.prepare("DELETE FROM pinned_traces WHERE project_id = ? AND trace_id = ?").run(
    projectId,
    traceId,
  );
}
