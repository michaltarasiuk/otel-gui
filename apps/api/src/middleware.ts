import { promisify } from "node:util";
import { gunzip } from "node:zlib";
import { bodyLimit } from "hono/body-limit";
import { defineMiddleware } from "hono/handler";
import { HTTPException } from "hono/http-exception";
import { LOOPBACK_HOST } from "./constants.ts";

export const LOCAL_HOSTNAMES = new Set(["localhost", LOOPBACK_HOST]);
const gunzipAsync = promisify(gunzip);

export const requireLocalHost = defineMiddleware(async (c, next) => {
  if (!LOCAL_HOSTNAMES.has(new URL(c.req.url).hostname)) {
    throw new HTTPException(403, { message: "Host must be localhost" });
  }
  await next();
});

export function limitBody(maxBytes: number) {
  return bodyLimit({
    maxSize: maxBytes,
    onError() {
      throw tooLarge(maxBytes);
    },
  });
}

export function gunzipBody(maxBytes: number) {
  return defineMiddleware(async (c, next) => {
    const encoding = c.req.header("content-encoding")?.trim().toLowerCase() ?? "identity";
    if (encoding === "gzip") {
      const compressed = await c.req.raw.arrayBuffer();
      const body = await gunzipAsync(compressed, { maxOutputLength: maxBytes }).catch(
        (error: NodeJS.ErrnoException) => {
          if (error.code === "ERR_BUFFER_TOO_LARGE") throw tooLarge(maxBytes);
          throw new HTTPException(400, { message: "Request body is not valid gzip" });
        },
      );
      c.req.raw = new Request(c.req.raw, { method: c.req.method, body });
    } else if (encoding !== "identity") {
      throw new HTTPException(415, { message: "Content-Encoding must be gzip or identity" });
    }
    await next();
  });
}

function tooLarge(maxBytes: number) {
  return new HTTPException(413, { message: `Request body exceeds ${maxBytes} bytes` });
}
