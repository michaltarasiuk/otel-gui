import { expect, test } from "vitest";
import { layOutServices } from "./service-graph.ts";

function edge(source: string, target: string) {
  return { source, target, calls: 1, failed: 0, p95: 1 };
}

function service(name: string) {
  return { name, calls: 1, failed: 0, p95: 1 };
}

function columns(graph: ReturnType<typeof layOutServices>) {
  return Object.fromEntries(graph.nodes.map(({ name, x }) => [name, x]));
}

test("puts a service to the right of everything that calls it", () => {
  const graph = layOutServices({
    services: ["web", "orders", "stock"].map(service),
    calls: [edge("web", "stock"), edge("web", "orders"), edge("orders", "stock")],
    databaseCalls: [edge("stock", "postgresql")],
  });

  expect(columns(graph)).toEqual({ web: 0, orders: 1, stock: 2, postgresql: 3 });
  expect(graph.edges.at(-1)).toMatchObject({
    targetName: "postgresql",
    points: [{ x: 2 }, { x: 3 }],
  });
});

test("leads a long line past the services between its ends", () => {
  const { nodes, edges } = layOutServices({
    services: ["web", "orders", "stock"].map(service),
    calls: [edge("web", "orders"), edge("orders", "stock"), edge("web", "stock")],
    databaseCalls: [],
  });
  const orders = nodes.find(({ name }) => name === "orders");
  const lane = edges.at(-1)?.points[1];

  expect(lane?.x).toBe(orders?.x);
  expect(lane?.y).not.toBe(orders?.y);
});

test("draws services that call each other", () => {
  const graph = layOutServices({
    services: ["a", "b"].map(service),
    calls: [edge("a", "b"), edge("b", "a")],
    databaseCalls: [],
  });

  expect(columns(graph)).toEqual({ a: 0, b: 1 });
});

test("keeps a database apart from a service with the same name", () => {
  const graph = layOutServices({
    services: [service("redis")],
    calls: [],
    databaseCalls: [edge("redis", "redis")],
  });

  expect(graph.nodes).toHaveLength(2);
});

test("lays out services with very many paths between them", () => {
  const names = Array.from({ length: 24 }, (_, i) => `s${i}`);
  const calls = names.flatMap((source, i) =>
    names
      .slice(i + 1)
      .toReversed()
      .map((target) => edge(source, target)),
  );

  expect(layOutServices({ services: names.map(service), calls, databaseCalls: [] }).width).toBe(24);
});
