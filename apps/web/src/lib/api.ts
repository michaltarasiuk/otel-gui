import { LOOPBACK_HOST, OTLP_HTTP_DEFAULT_PORT } from "@otel-gui/api/constants";
import type { AppType } from "@otel-gui/api";
import { hc } from "hono/client";

export const { api } = hc<AppType>("/");

export const OTLP_ADDRESS = `${LOOPBACK_HOST}:${OTLP_HTTP_DEFAULT_PORT}`;
