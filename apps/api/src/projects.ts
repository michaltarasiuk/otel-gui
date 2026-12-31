import type { Database } from "better-sqlite3";
import { HTTPException } from "hono/http-exception";
import { DEFAULT_PROJECT_ID, PROJECT_HEADER } from "./constants.ts";

const PROJECT_NAME = /^[\w.-]{1,64}$/;

export function projectOf(header: string | undefined) {
  if (header === undefined || header === "") return DEFAULT_PROJECT_ID;
  if (!PROJECT_NAME.test(header)) {
    throw new HTTPException(400, {
      message: `${PROJECT_HEADER} must have up to 64 letters, digits, dots, dashes or underscores`,
    });
  }
  return header;
}

export function listProjects(db: Database) {
  const used = db
    .prepare<[], string>("SELECT DISTINCT project_id FROM services ORDER BY project_id")
    .pluck()
    .all();
  return [...new Set([DEFAULT_PROJECT_ID, ...used])];
}
