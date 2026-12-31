import { LOOPBACK_HOST, OTLP_HTTP_DEFAULT_PORT, PROJECT_HEADER } from "@otel-gui/api/constants";
import type { AppType } from "@otel-gui/api";
import { hc } from "hono/client";
import { currentProject } from "./projects.ts";

export const { api } = hc<AppType>("/", { headers: projectHeaders });

const httpPort = import.meta.env.PROD ? location.port : OTLP_HTTP_DEFAULT_PORT;

export const otlpAddress = `${LOOPBACK_HOST}:${httpPort}`;

export function projectHeaders() {
  return { [PROJECT_HEADER]: currentProject() };
}
