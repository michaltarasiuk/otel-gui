import type { Database } from "better-sqlite3";
import { groupId } from "./group-id.ts";
import { countPerStep, NANOS_PER_MILLI, smallChartRange } from "./histogram.ts";
import { matchingLogs } from "./log-store.ts";
import type { LogFilters } from "./log-store.ts";
import { messagePattern } from "./message-pattern.ts";

interface ShortLog {
  id: bigint;
  time: bigint;
  severity: bigint;
  service: string;
  message: string;
  traceId: string | null;
  spanId: string | null;
}

const MAX_LOGS = 5000;
const MAX_NEWEST = 50;

export function logPatterns(db: Database, projectId: string, filters: LogFilters) {
  const { where, parameters } = matchingLogs(projectId, filters);
  const logs = db
    .prepare<Record<string, unknown>, ShortLog>(
      `SELECT
        id,
        time_unix_nano AS time,
        severity,
        service,
        CASE body WHEN '' THEN event_name ELSE body END AS message,
        trace_id AS traceId,
        span_id AS spanId
      FROM logs
      WHERE ${where}
      ORDER BY time_unix_nano DESC, id DESC
      LIMIT ${MAX_LOGS}`,
    )
    .all(parameters);
  const newest = logs[0];
  const oldest = logs.at(-1);
  if (!newest || !oldest) return { isCut: false, patterns: [] };

  const range = smallChartRange(oldest.time, newest.time, filters);
  const groups = Map.groupBy(logs, ({ service, severity, message }) =>
    groupId([service, Number(severity), messagePattern(message)]),
  );
  return {
    isCut: logs.length === MAX_LOGS,
    patterns: [...groups].map(([id, similar]) => {
      const latest = similar[0]!;
      return {
        id,
        pattern: messagePattern(latest.message),
        service: latest.service,
        severity: Number(latest.severity),
        count: similar.length,
        firstSeen: String(similar.at(-1)!.time),
        lastSeen: String(latest.time),
        counts: countPerStep(
          similar.map(({ time }) => Number(time / NANOS_PER_MILLI)),
          range,
        ),
        newest: similar
          .slice(0, MAX_NEWEST)
          .map(({ time, id: logId, message, traceId, spanId }) => ({
            id: Number(logId),
            message,
            traceId,
            spanId,
            timeUnixNano: String(time),
          })),
      };
    }),
  };
}
