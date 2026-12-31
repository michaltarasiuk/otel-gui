import {
  LOOPBACK_HOST,
  OTLP_GRPC_DEFAULT_PORT,
  OTLP_HTTP_DEFAULT_PORT,
  PROJECT_HEADER,
} from "@otel-gui/api/constants";
import type { AppType } from "@otel-gui/api";
import { hc } from "hono/client";
import { currentProject } from "./projects.ts";

export const { api } = hc<AppType>("/", { headers: projectHeaders });

const HTTP_PORT = import.meta.env.PROD ? location.port : OTLP_HTTP_DEFAULT_PORT;

export const OTLP_ADDRESS = `${LOOPBACK_HOST}:${HTTP_PORT}`;
export const OTLP_GRPC_ADDRESS = `${LOOPBACK_HOST}:${OTLP_GRPC_DEFAULT_PORT}`;

export function projectHeaders() {
  return { [PROJECT_HEADER]: currentProject() };
}
