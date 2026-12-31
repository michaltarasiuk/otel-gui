export const LOOPBACK_HOST = "127.0.0.1";
export const OTLP_HTTP_DEFAULT_PORT = 4318;
export const OTLP_GRPC_DEFAULT_PORT = 4317;
export const DEFAULT_PROJECT_ID = "local";
export const PROJECT_HEADER = "x-otel-gui-project";

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export const TIME_STEPS = [
  [1, 2, 5, 10, 20, 50, 100, 200, 500],
  [1, 2, 5, 10, 15, 30].map((seconds) => seconds * SECOND),
  [1, 2, 5, 10, 15, 30].map((minutes) => minutes * MINUTE),
  [1, 2, 3, 6, 12].map((hours) => hours * HOUR),
  [1, 2, 7, 14, 30, 90, 365].map((days) => days * DAY),
].flat();
