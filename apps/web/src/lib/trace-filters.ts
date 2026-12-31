export interface TraceFilters {
  query?: string;
  errors?: boolean;
  longerThan?: number;
}

export function parseTraceFilters(search: Record<string, unknown>) {
  const { query, errors, longerThan } = search;
  const filters: TraceFilters = {};
  if (query !== undefined) filters.query = String(query);
  if (errors === true) filters.errors = true;
  if (Number.isSafeInteger(longerThan) && Number(longerThan) >= 0) {
    filters.longerThan = Number(longerThan);
  }
  return filters;
}

export function isFiltering(filters: TraceFilters) {
  return Object.values(filters).some((value) => value !== undefined);
}
