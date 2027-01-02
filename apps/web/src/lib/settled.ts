import { useEffect, useState } from "react";

const SETTLE_MS = 200;

export function useSettled<T>(value: T) {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timeout = setTimeout(() => setSettled(value), SETTLE_MS);
    return () => clearTimeout(timeout);
  }, [value]);
  return settled;
}
