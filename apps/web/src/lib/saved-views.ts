import { parseTraceFilters } from "./trace-filters.ts";
import type { TraceFilters } from "./trace-filters.ts";

export interface SavedView {
  name: string;
  filters: TraceFilters;
}

const STORAGE_KEY = "saved-views";

export function readViews(): SavedView[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]");
    if (!Array.isArray(stored)) return [];
    return stored.map(({ name, filters }) => ({
      name: String(name),
      filters: parseTraceFilters(filters),
    }));
  } catch {
    return [];
  }
}

export function writeViews(views: SavedView[]) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(views));
}

export function withView(views: SavedView[], view: SavedView) {
  return [...views.filter(({ name }) => name !== view.name), view].toSorted((a, b) =>
    a.name.localeCompare(b.name),
  );
}
