import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { api } from "../lib/api.ts";

export const Route = createFileRoute("/")({ component: Home });

function Home() {
  const health = useQuery({
    queryKey: ["health"],
    queryFn: async () => {
      const res = await api.health.$get();
      if (!res.ok) throw new Error(`API responded with ${res.status}`);
      return res.json();
    },
  });

  return (
    <main className="mx-auto max-w-5xl p-6">
      <h1 className="text-xl font-semibold">otel-gui</h1>
      <p className="mt-2 text-neutral-600">
        API: {health.isPending ? "checking" : (health.data?.status ?? "unreachable")}
      </p>
    </main>
  );
}
