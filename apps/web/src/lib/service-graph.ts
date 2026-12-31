import type { ServiceMap } from "./queries.ts";

type Edge = ServiceMap["calls"][number];
type Service = ServiceMap["services"][number];

export interface GraphPoint {
  x: number;
  y: number;
}

export interface GraphNode extends GraphPoint {
  id: string;
  name: string;
  service?: Service;
}

export interface GraphEdge extends Edge {
  id: string;
  targetName: string;
  points: GraphPoint[];
}

const DATABASE_PREFIX = "database:";
const ORDER_PASSES = 8;

export function layOutServices({ services, calls, databaseCalls }: ServiceMap) {
  const edges = [
    ...calls.map((edge) => ({ ...edge, targetName: edge.target })),
    ...databaseCalls.map((edge) => ({
      ...edge,
      target: DATABASE_PREFIX + edge.target,
      targetName: edge.target,
    })),
  ];
  const ids = [
    ...new Set([
      ...services.map(({ name }) => name),
      ...edges.flatMap(({ source, target }) => [source, target]),
    ]),
  ];
  const columnOf = columnsOf(ids, edges);
  const routes = edges.map(({ source, target }) => [
    source,
    ...lanesTo(target, columnOf.get(source)! + 1, columnOf.get(target)!),
    target,
  ]);
  const columns: string[][] = [];
  for (const [id, column] of columnOf) (columns[column] ??= []).push(id);
  for (const route of routes) {
    for (const [step, lane] of route.slice(1, -1).entries()) {
      const column = columns[columnOf.get(route[0]!)! + step + 1]!;
      if (!column.includes(lane)) column.push(lane);
    }
  }

  const tallest = Math.max(0, ...columns.map(({ length }) => length));
  const pointOf = new Map(
    orderColumns(columns, routes).flatMap((column, x) =>
      column.map((id, index): [string, GraphPoint] => [
        id,
        { x, y: index + (tallest - column.length) / 2 },
      ]),
    ),
  );

  return {
    width: columns.length,
    height: tallest,
    nodes: ids.map((id): GraphNode => {
      const isDatabase = id.startsWith(DATABASE_PREFIX);
      return {
        id,
        name: isDatabase ? id.slice(DATABASE_PREFIX.length) : id,
        service: isDatabase ? undefined : services.find(({ name }) => name === id),
        ...pointOf.get(id)!,
      };
    }),
    edges: edges.map((edge, i): GraphEdge => ({
      ...edge,
      id: `${edge.source}\n${edge.target}`,
      points: routes[i]!.map((id) => pointOf.get(id)!),
    })),
  };
}

function lanesTo(target: string, first: number, end: number) {
  return Array.from({ length: Math.max(end - first, 0) }, (_, i) => `lane:${first + i}:${target}`);
}

function columnsOf(ids: string[], edges: Edge[]) {
  const targetsOf = Map.groupBy(edges, ({ source }) => source);
  const called = new Set(edges.map(({ target }) => target));
  const forward = new Map<string, string[]>();
  const finished: string[] = [];

  function visit(id: string, path: Set<string>) {
    if (forward.has(id)) return;
    path.add(id);
    const targets = (targetsOf.get(id) ?? [])
      .map(({ target }) => target)
      .filter((target) => !path.has(target));
    forward.set(id, targets);
    for (const target of targets) visit(target, path);
    path.delete(id);
    finished.push(id);
  }

  for (const id of ids.toSorted((a, b) => Number(called.has(a)) - Number(called.has(b)))) {
    visit(id, new Set());
  }

  const columnOf = new Map<string, number>();
  for (const id of finished.toReversed()) {
    const column = columnOf.get(id) ?? 0;
    columnOf.set(id, column);
    for (const target of forward.get(id) ?? []) {
      columnOf.set(target, Math.max(columnOf.get(target) ?? 0, column + 1));
    }
  }
  return columnOf;
}

function orderColumns(columns: string[][], routes: string[][]) {
  const steps = routes.flatMap((route) => route.slice(1).map((id, i) => [route[i]!, id] as const));
  let ordered = columns.map((column) => column.toSorted());
  for (let pass = 0; pass < ORDER_PASSES; pass++) {
    const position = new Map(
      ordered.flatMap((column) =>
        column.map((id, index) => [id, (index + 0.5) / column.length] as const),
      ),
    );
    const placeOf = (id: string) => {
      const neighbors = steps.flatMap(([source, target]) =>
        source === id ? [target] : target === id ? [source] : [],
      );
      const total = neighbors.reduce((sum, neighbor) => sum + position.get(neighbor)!, 0);
      return neighbors.length === 0 ? position.get(id)! : total / neighbors.length;
    };
    ordered = ordered.map((column) => column.toSorted((a, b) => placeOf(a) - placeOf(b)));
  }
  return ordered;
}
