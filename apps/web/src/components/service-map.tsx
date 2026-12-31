import { useState } from "react";
import { cn } from "../lib/cn.ts";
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

const NODE_WIDTH = 200;
const NODE_HEIGHT = 48;
const COLUMN_WIDTH = 320;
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
    width: Math.max((width - 1) * COLUMN_WIDTH + NODE_WIDTH, 0),
    height: Math.max((height - 1) * ROW_HEIGHT + NODE_HEIGHT, 0),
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
              className={cn(
                "fill-none transition-opacity",
                edge.failed > 0 ? "stroke-error" : "stroke-field",
                isDimmed(edge) && "opacity-20",
              )}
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
              className={cn(
                "absolute -translate-1/2 rounded-sm bg-paper px-1 text-small whitespace-nowrap tabular-nums transition-opacity",
                edge.failed > 0 ? "text-error-ink" : "text-muted",
                isDimmed(edge) && "opacity-20",
              )}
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
            className="absolute h-12 w-50"
            style={{ left: node.x * COLUMN_WIDTH, top: node.y * ROW_HEIGHT }}
            onPointerEnter={() => setHovered(node.id)}
            onPointerLeave={() => setHovered(null)}
          >
            {node.service ? (
              <button
                type="button"
                onClick={() => onSelect(node.id)}
                className={cn(
                  "flex size-full cursor-default flex-col justify-center rounded-md border px-3 text-start hover:bg-hover",
                  node.id === selected ? "border-focus bg-selected" : "border-field bg-paper",
                )}
              >
                <span className="flex max-w-full font-medium">
                  <ServiceName service={node.name} />
                </span>
                <span className="max-w-full truncate text-small text-muted tabular-nums">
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

function pathOf(edge: GraphEdge) {
  const curves = curvesOf(edge);
  const { start } = curves[0]!;
  return `M${start.x} ${start.y}${curves
    .map(
      ({ leave, arrive, end }) =>
        `C${leave.x} ${leave.y} ${arrive.x} ${arrive.y} ${end.x} ${end.y}`,
    )
    .join("")}`;
}

function labelPosition(edge: GraphEdge) {
  const { start, leave, arrive, end } = curvesOf(edge)[0]!;
  const rest = 1 - LABEL_AT;
  const along = (axis: "x" | "y") =>
    rest ** 3 * start[axis] +
    3 * rest ** 2 * LABEL_AT * leave[axis] +
    3 * rest * LABEL_AT ** 2 * arrive[axis] +
    LABEL_AT ** 3 * end[axis];
  return { left: along("x"), top: along("y") };
}

function curvesOf({ points }: GraphEdge) {
  const stops = points.map(({ x, y }, i) => {
    const across = i === 0 ? NODE_WIDTH : i === points.length - 1 ? 0 : NODE_WIDTH / 2;
    return { x: x * COLUMN_WIDTH + across, y: y * ROW_HEIGHT + NODE_HEIGHT / 2 };
  });
  const slopes = stops.map((stop, i) => slopeAt(stops[i - 1], stop, stops[i + 1]));
  return stops.slice(1).map((end, i) => {
    const start = stops[i]!;
    const bend = Math.max(Math.abs(end.x - start.x), COLUMN_WIDTH - NODE_WIDTH) / 2;
    return {
      start,
      leave: { x: start.x + bend, y: start.y + slopes[i]! * bend },
      arrive: { x: end.x - bend, y: end.y - slopes[i + 1]! * bend },
      end,
    };
  });
}

function slopeAt(before: GraphPoint | undefined, at: GraphPoint, after: GraphPoint | undefined) {
  if (!before || !after) return 0;
  const arriving = (at.y - before.y) / (at.x - before.x);
  const leaving = (after.y - at.y) / (after.x - at.x);
  return arriving * leaving > 0
    ? Math.sign(leaving) * Math.min(Math.abs(arriving), Math.abs(leaving))
    : 0;
}
