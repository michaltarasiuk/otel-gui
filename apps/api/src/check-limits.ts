import { readFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { hc } from "hono/client";
import * as z from "zod";
import type { AppType } from "./app.ts";
import { LOOPBACK_HOST, OTLP_HTTP_DEFAULT_PORT, PROJECT_HEADER } from "./constants.ts";
import { Limits } from "./limits.ts";

const USAGE = "Usage: pnpm check-limits limits.json [--url http://127.0.0.1:4318] [--project name]";
const BROKEN = 1;
const COULD_NOT_CHECK = 2;

const { values: options, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    url: { type: "string", default: `http://${LOOPBACK_HOST}:${OTLP_HTTP_DEFAULT_PORT}` },
    project: { type: "string", default: "" },
  },
});
const [path] = positionals;

if (path === undefined) {
  stop(USAGE);
} else {
  const limits = await readLimits(path);
  if (limits) await check(limits);
}

async function readLimits(file: string) {
  try {
    return Limits.parse(JSON.parse(await readFile(file, "utf8")));
  } catch (error) {
    stop(`Can't use ${file}. ${error instanceof z.ZodError ? z.prettifyError(error) : error}`);
    return null;
  }
}

async function check(limits: z.infer<typeof Limits>) {
  const { api } = hc<AppType>(options.url, { headers: { [PROJECT_HEADER]: options.project } });
  const res = await api.limits.check.$post({ json: limits }).catch(() => null);
  if (!res?.ok) {
    stop(`No answer from otel-gui on ${options.url}${res ? `, status ${res.status}` : ""}.`);
    return;
  }

  const link = options.project && `?project=${encodeURIComponent(options.project)}`;
  const { results } = await res.json();
  for (const { operation, service, calls, isCut, broken } of results) {
    const isMet = calls > 0 && broken.length === 0;
    const name = service === undefined ? operation : `${operation} in ${service}`;
    console.log(`${isMet ? "ok  " : "FAIL"} ${name}, ${calls} ${calls === 1 ? "call" : "calls"}`);
    if (isCut) console.log("     Older calls were not checked.");
    if (calls === 0) console.log("     It never ran, so there is nothing to check.");
    for (const { measure, max, value, traceId } of broken) {
      const unit = measure === "duration" ? "ms" : measure;
      console.log(`     ${Math.ceil(value)} ${unit}, the limit is ${max}`);
      console.log(`     ${options.url}/traces/${traceId}${link}`);
    }
  }
  if (results.some(({ calls, broken }) => calls === 0 || broken.length > 0)) {
    process.exitCode = BROKEN;
  }
}

function stop(message: string) {
  console.error(message);
  process.exitCode = COULD_NOT_CHECK;
}
