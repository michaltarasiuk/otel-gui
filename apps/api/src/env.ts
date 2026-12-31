import { fileURLToPath } from "node:url";
import * as z from "zod";
import { OTLP_GRPC_DEFAULT_PORT, OTLP_HTTP_DEFAULT_PORT } from "./constants.ts";

const Port = z.coerce.number().int().min(1).max(65535);

const Env = z.object({
  PORT: Port.default(OTLP_HTTP_DEFAULT_PORT),
  GRPC_PORT: Port.default(OTLP_GRPC_DEFAULT_PORT),
  ALLOWED_ORIGINS: z
    .string()
    .default("")
    .transform((origins) => origins.split(",").map((origin) => origin.trim())),
  MAX_SPANS: z.coerce.number().int().min(1).default(500_000),
  MAX_LOGS: z.coerce.number().int().min(1).default(500_000),
  MAX_METRIC_POINTS: z.coerce.number().int().min(1).default(500_000),
  DATABASE_PATH: z
    .string()
    .min(1)
    .default(fileURLToPath(new URL("../data/otel-gui.db", import.meta.url))),
});

export const env = Env.parse(process.env);
