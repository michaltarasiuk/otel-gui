import { serve } from "@hono/node-server";
import { app } from "./app.ts";

// 4318 is the OTLP/HTTP default. Loopback only: there is no auth.
const port = Number(process.env.PORT ?? 4318);

serve({ fetch: app.fetch, hostname: "127.0.0.1", port }, (info) => {
  console.log(`api listening on http://127.0.0.1:${info.port}`);
});
