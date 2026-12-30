import type { AppType } from "@otel-gui/api";
import { hc } from "hono/client";

export const { api } = hc<AppType>("/");
