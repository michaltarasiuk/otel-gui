import { DEFAULT_PROJECT_ID } from "@otel-gui/api/constants";

const STORAGE_KEY = "otel-gui.project";

export function currentProject() {
  return localStorage.getItem(STORAGE_KEY) ?? DEFAULT_PROJECT_ID;
}

export function openProject(project: string) {
  localStorage.setItem(STORAGE_KEY, project);
  location.assign("/");
}
