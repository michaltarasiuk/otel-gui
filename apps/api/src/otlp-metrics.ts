import * as z from "zod";
import type { ExportMetricsServiceRequest } from "./gen/opentelemetry/proto/collector/metrics/v1/metrics_service_pb.js";
import type { KeyValue } from "./gen/opentelemetry/proto/common/v1/common_pb.js";
import { AggregationTemporality } from "./gen/opentelemetry/proto/metrics/v1/metrics_pb.js";
import type {
  Exemplar,
  ExponentialHistogramDataPoint,
  HistogramDataPoint,
  Metric,
  NumberDataPoint,
  SummaryDataPoint,
} from "./gen/opentelemetry/proto/metrics/v1/metrics_pb.js";
import {
  attributesToJson,
  describeResource,
  MAX_REPORTED_VIOLATIONS,
  toHex,
  unixNano,
} from "./otlp.ts";
import type { Violation } from "./otlp.ts";

export type MetricKind = "gauge" | "counter" | "sum" | "histogram";
export type PointRow = SeriesRow & PointValues & PointTimes;

export interface SeriesRow {
  name: string;
  kind: MetricKind;
  unit: string;
  description: string;
  isDelta: number;
  service: string;
  scopeName: string;
  scopeVersion: string;
  attributes: string;
  resourceAttributes: string;
}

interface PointTimes {
  timeUnixNano: bigint;
  startTimeUnixNano: bigint;
}

interface PointValues {
  value: number | null;
  count: number | null;
  min: number | null;
  max: number | null;
  bounds: string;
  buckets: string;
  exemplars: string;
}

type DataPoint =
  | NumberDataPoint
  | HistogramDataPoint
  | ExponentialHistogramDataPoint
  | SummaryDataPoint;

export interface StoredExemplar {
  time: number;
  value: number;
  traceId: string;
  spanId: string;
}

const NO_RECORDED_VALUE = 1;
const ValidPoint = z.object({
  timeUnixNano: unixNano,
  startTimeUnixNano: z.int64("must be below 2^63"),
  count: z.int64("must be below 2^63").optional(),
});
const NO_BUCKETS = { count: null, min: null, max: null, bounds: "[]", buckets: "[]" };

export function parseMetrics({ resourceMetrics }: ExportMetricsServiceRequest) {
  const points: PointRow[] = [];
  const violations: Violation[] = [];
  let rejectedPoints = 0;

  for (const [r, { resource, scopeMetrics }] of resourceMetrics.entries()) {
    const resourceFields = describeResource(resource);
    for (const [s, { scope, metrics }] of scopeMetrics.entries()) {
      for (const [m, metric] of metrics.entries()) {
        const series = describeMetric(metric);
        for (const [i, point] of (metric.data.value?.dataPoints ?? []).entries()) {
          const { error } = ValidPoint.safeParse(point);
          const values = valuesOf(point);
          if (error) {
            rejectedPoints += 1;
            if (violations.length < MAX_REPORTED_VIOLATIONS) {
              violations.push({
                field: `resourceMetrics[${r}].scopeMetrics[${s}].metrics[${m}].dataPoints[${i}].${error.issues[0]!.path.join(".")}`,
                description: error.issues[0]!.message,
              });
            }
          } else if (values && !(point.flags & NO_RECORDED_VALUE)) {
            points.push({
              ...series,
              ...resourceFields,
              scopeName: scope?.name ?? "",
              scopeVersion: scope?.version ?? "",
              ...values,
              attributes: sortedJson(point.attributes),
              timeUnixNano: point.timeUnixNano,
              startTimeUnixNano: point.startTimeUnixNano,
            });
          }
        }
      }
    }
  }

  return { points, rejectedPoints, violations };
}

function describeMetric({ name, unit, description, data }: Metric) {
  const temporality =
    data.value && "aggregationTemporality" in data.value ? data.value.aggregationTemporality : null;
  return {
    name,
    kind: kindOf(data),
    unit,
    description,
    isDelta: Number(temporality === AggregationTemporality.DELTA),
  };
}

function kindOf(data: Metric["data"]): MetricKind {
  if (data.case === "gauge") {
    return "gauge";
  } else if (data.case === "sum") {
    return data.value.isMonotonic ? "counter" : "sum";
  } else {
    return "histogram";
  }
}

function valuesOf(point: DataPoint): PointValues | null {
  if (point.$typeName === "opentelemetry.proto.metrics.v1.NumberDataPoint") {
    const value = Number(point.value.value);
    const exemplars = exemplarsToJson(point.exemplars);
    return Number.isFinite(value) ? { ...NO_BUCKETS, value, exemplars } : null;
  }

  const { sum } = point;
  const totals = {
    value: sum !== undefined && Number.isFinite(sum) ? sum : null,
    count: Number(point.count),
  };
  if (point.$typeName === "opentelemetry.proto.metrics.v1.SummaryDataPoint") {
    return { ...NO_BUCKETS, ...totals, exemplars: "[]" };
  }

  const { bounds, buckets } =
    point.$typeName === "opentelemetry.proto.metrics.v1.HistogramDataPoint"
      ? { bounds: point.explicitBounds, buckets: point.bucketCounts.map(Number) }
      : explicitBuckets(point);
  return {
    ...totals,
    min: point.min ?? null,
    max: point.max ?? null,
    bounds: JSON.stringify(bounds),
    buckets: JSON.stringify(buckets),
    exemplars: exemplarsToJson(point.exemplars),
  };
}

function explicitBuckets(point: ExponentialHistogramDataPoint) {
  const base = 2 ** (2 ** -point.scale);
  const negative = point.negative ?? { offset: 0, bucketCounts: [] };
  const positive = point.positive ?? { offset: 0, bucketCounts: [] };
  const below = negative.bucketCounts.map((count, i) => ({
    upper: -(base ** (negative.offset + i)),
    count: Number(count),
  }));
  const above = positive.bucketCounts.map((count, i) => ({
    upper: base ** (positive.offset + i + 1),
    count: Number(count),
  }));
  const zero = { upper: point.zeroThreshold, count: Number(point.zeroCount) };
  const lowest = base ** positive.offset;
  const gap = above.length > 0 && lowest > zero.upper ? [{ upper: lowest, count: 0 }] : [];
  const all = [...below.toReversed(), zero, ...gap, ...above];
  return { bounds: all.map(({ upper }) => upper), buckets: [...all.map(({ count }) => count), 0] };
}

function exemplarsToJson(exemplars: Exemplar[]) {
  return JSON.stringify(
    exemplars
      .map(({ timeUnixNano, value, traceId, spanId }): StoredExemplar => ({
        time: Number(timeUnixNano) / 1_000_000,
        value: Number(value.value),
        traceId: toHex(traceId),
        spanId: toHex(spanId),
      }))
      .filter(({ traceId, value }) => traceId !== "" && Number.isFinite(value)),
  );
}

function sortedJson(attributes: KeyValue[]) {
  return attributesToJson(attributes.toSorted((a, b) => (a.key < b.key ? -1 : 1)));
}
