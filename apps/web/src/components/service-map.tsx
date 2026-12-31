import { useState } from "react";
import { formatDuration, formatShare } from "../lib/format.ts";
import type { ServiceMap as ServiceMapData } from "../lib/queries.ts";
import { layOutServices } from "../lib/service-graph.ts";
import type { GraphEdge, GraphNode, GraphPoint } from "../lib/service-graph.ts";
import { ServiceName } from "./service-name.tsx";

interface ServiceMapProps {
  map: ServiceMapData;
  selected?: string;
  onSelect: (service: string) => void;
}

const NODE_WIDTH = 176;
const NODE_HEIGHT = 48;
const COLUMN_WIDTH = 328;
const ROW_HEIGHT = 72;
const LABEL_AT = 0.4;
const MAX_LINE_WIDTH = 4;
const NUMBER_FORMAT = new Intl.NumberFormat("en", { notation: "compact" });

export function ServiceMap({ map, selected, onSelect }: ServiceMapProps) {
  const [hovered, setHovered] = useState<string | null>(null);
  const { width, height, nodes, edges } = layOutServices(map);
  const pointed = hovered ?? selected;
  const busiest = Math.max(1, ...edges.map(({ calls }) => calls));
  const size = {
    width: (width - 1) * COLUMN_WIDTH + NODE_WIDTH,
    height: (height - 1) * ROW_HEIGHT + NODE_HEIGHT,
  };

  function isDimmed({ source, target }: GraphEdge) {
    return pointed !== undefined && source !== pointed && target !== pointed;
  }

  return (
    <div className="flex min-h-full w-max min-w-full p-8">
      <div className="relative m-auto" style={size}>
        <svg {...size} aria-hidden="true" className="absolute inset-0 overflow-visible">
          {edges.map((edge) => (
            <path
              key={edge.id}
              d={pathOf(edge)}
              className={`fill-none transition-opacity ${edge.failed > 0 ? "stroke-error" : "stroke-field"} ${isDimmed(edge) ? "opacity-20" : ""}`}
              strokeWidth={
                1 + (Math.log1p(edge.calls) / Math.log1p(busiest)) * (MAX_LINE_WIDTH - 1)
              }
            />
          ))}
        </svg>
        <ul aria-label="Calls between services">
          {edges.map((edge) => (
            <li
              key={edge.id}
              title={`${edge.source} calls ${edge.targetName} ${edge.calls} times, ${edge.failed} failed, p95 ${formatDuration(edge.p95)}`}
              className={`absolute -translate-1/2 rounded-sm bg-paper px-1 text-small whitespace-nowrap tabular-nums transition-opacity ${edge.failed > 0 ? "text-error-ink" : "text-muted"} ${isDimmed(edge) ? "opacity-20" : ""}`}
              style={labelPosition(edge)}
            >
              <span className="sr-only">
                {edge.source} calls {edge.targetName}{" "}
              </span>
              {NUMBER_FORMAT.format(edge.calls)}×
              {edge.failed > 0 && `, ${formatShare(edge.failed / edge.calls)} failed`}
            </li>
          ))}
        </ul>
        {nodes.map((node) => (
          <div
            key={node.id}
            className="absolute h-12 w-44"
            style={{ left: node.x * COLUMN_WIDTH, top: node.y * ROW_HEIGHT }}
            onPointerEnter={() => setHovered(node.id)}
            onPointerLeave={() => setHovered(null)}
          >
            {node.service ? (
              <button
                type="button"
                onClick={() => onSelect(node.id)}
                className={`flex size-full cursor-default flex-col justify-center rounded-md border px-3 text-left hover:bg-hover ${node.id === selected ? "border-focus bg-selected" : "border-field bg-paper"}`}
              >
                <span className="flex max-w-full font-medium">
                  <ServiceName service={node.name} />
                </span>
                <span className="text-small text-muted tabular-nums">
                  p95 {formatDuration(node.service.p95)}
                  {node.service.failed > 0 && (
                    <span className="text-error-ink">
                      , {formatShare(node.service.failed / node.service.calls)} failed
                    </span>
                  )}
                </span>
              </button>
            ) : (
              <Outside node={node} isDatabase={node.id !== node.name} />
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

function Outside({ node, isDatabase }: { node: GraphNode; isDatabase: boolean }) {
  return (
    <div className="flex size-full flex-col justify-center rounded-md border border-dashed border-field bg-chrome px-3">
      <span className="truncate font-medium">{node.name}</span>
      <span className="text-small text-muted">{isDatabase ? "database" : "service"}</span>
    </div>
  );
}

function pathOf({ points }: GraphEdge) {
  return points
    .slice(1)
    .map((to, i) => {
      const { start, end, bend } = curveBetween(points[i]!, to);
      const curve = `${start.x + bend} ${start.y} ${end.x - bend} ${end.y} ${end.x} ${end.y}`;
      return `${i === 0 ? "M" : "L"}${start.x} ${start.y}C${curve}`;
    })
    .join("");
}

function labelPosition({ points }: GraphEdge) {
  const { start, end, bend } = curveBetween(points[0]!, points[1]!);
  const rest = 1 - LABEL_AT;
  const [first, second, third, fourth] = [
    rest ** 3,
    3 * rest ** 2 * LABEL_AT,
    3 * rest * LABEL_AT ** 2,
    LABEL_AT ** 3,
  ];
  return {
    left: first * start.x + second * (start.x + bend) + third * (end.x - bend) + fourth * end.x,
    top: (first + second) * start.y + (third + fourth) * end.y,
  };
}

function curveBetween(from: GraphPoint, to: GraphPoint) {
  const start = { x: from.x * COLUMN_WIDTH + NODE_WIDTH, y: from.y * ROW_HEIGHT + NODE_HEIGHT / 2 };
  const end = { x: to.x * COLUMN_WIDTH, y: to.y * ROW_HEIGHT + NODE_HEIGHT / 2 };
  return { start, end, bend: Math.max(Math.abs(end.x - start.x), COLUMN_WIDTH - NODE_WIDTH) / 2 };
}
