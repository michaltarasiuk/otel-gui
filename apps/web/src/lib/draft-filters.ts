import { hashKey } from "@tanstack/react-query";
import { useState } from "react";

interface Address<Filters> {
  search: Filters;
  pending: string[];
}

interface DraftOptions<Filters> {
  send: (filters: Filters) => void;
  onReplaced: () => void;
}

export function useDraftFilters<Filters extends object>(
  search: Filters,
  { send, onReplaced }: DraftOptions<Filters>,
) {
  const [filters, setFilters] = useState(search);
  const [address, setAddress] = useState<Address<Filters>>({ search, pending: [] });

  if (hashKey([address.search]) !== hashKey([search])) {
    const sent = address.pending.indexOf(hashKey([search]));
    setAddress({ search, pending: sent === -1 ? [] : address.pending.slice(sent + 1) });
    if (sent === -1) {
      setFilters(search);
      onReplaced();
    }
  }

  function changeFilters(changed: Filters) {
    setFilters(changed);
    setAddress(({ search: current, pending }) => ({
      search: current,
      pending: [...pending, hashKey([changed])],
    }));
    send(changed);
  }

  return [filters, changeFilters] as const;
}

export function differs<Filters extends object>(
  names: (keyof Filters)[],
  filters: Filters,
  shown = filters,
) {
  return names.some((name) => filters[name] !== shown[name]);
}
