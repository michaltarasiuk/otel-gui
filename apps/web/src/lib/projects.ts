import { DEFAULT_PROJECT_ID } from "@otel-gui/api/constants";

const STORAGE_KEY = "otel-gui.project";

export function currentProject() {
  return sessionStorage.getItem(STORAGE_KEY) ?? DEFAULT_PROJECT_ID;
}

export function openProject(project: string) {
  localStorage.setItem(STORAGE_KEY, project);
  sessionStorage.setItem(STORAGE_KEY, project);
  location.assign("/");
}

export function keepProjectInTab() {
  const address = new URL(location.href);
  const linked = address.searchParams.get("project");
  const project =
    linked ?? sessionStorage.getItem(STORAGE_KEY) ?? localStorage.getItem(STORAGE_KEY);
  if (project !== null) sessionStorage.setItem(STORAGE_KEY, project);
  if (linked !== null) {
    address.searchParams.delete("project");
    history.replaceState(history.state, "", address);
  }
}
