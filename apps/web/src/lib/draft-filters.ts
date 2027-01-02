import { hashKey } from "@tanstack/react-query";
import { useState } from "react";

interface Address<T> {
  search: T;
  pending: string[];
}

interface DraftOptions<T> {
  send: (filters: T) => void;
  onReplaced: () => void;
}

export function useDraftFilters<T extends object>(
  search: T,
  { send, onReplaced }: DraftOptions<T>,
) {
  const [filters, setFilters] = useState(search);
  const [address, setAddress] = useState<Address<T>>({ search, pending: [] });

  if (hashKey([address.search]) !== hashKey([search])) {
    const sent = address.pending.indexOf(hashKey([search]));
    setAddress({ search, pending: sent === -1 ? [] : address.pending.slice(sent + 1) });
    if (sent === -1) {
      setFilters(search);
      onReplaced();
    }
  }

  function changeFilters(changed: T) {
    setFilters(changed);
    setAddress(({ search: current, pending }) => ({
      search: current,
      pending: [...pending, hashKey([changed])],
    }));
    send(changed);
  }

  return [filters, changeFilters] as const;
}

export function differs<T extends object>(names: (keyof T)[], filters: T, shown = filters) {
  return names.some((name) => filters[name] !== shown[name]);
}
