import { useQuery } from "@tanstack/react-query";
import type { QueryKey, UseQueryOptions } from "@tanstack/react-query";

// TanStack Query makes a query without data "pending" again on every retry. Here it stays failed
// until data arrives, so a view doesn't blink between its error and its skeleton.
export function useQueryState<T, K extends QueryKey>(options: UseQueryOptions<T, Error, T, K>) {
  const { data, isError, errorUpdateCount, isPlaceholderData, isFetchedAfterMount, refetch } =
    useQuery(options);
  const isMissing = data === undefined || isPlaceholderData;
  const hasFailed = isMissing && isFetchedAfterMount && errorUpdateCount > 0;

  return {
    data: hasFailed ? undefined : data,
    isLoading: data === undefined && !hasFailed,
    isError: hasFailed || isError,
    isOutdated: isPlaceholderData && !hasFailed,
    isFetchedAfterMount,
    refetch,
  };
}
