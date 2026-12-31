import { LOOPBACK_HOST, OTLP_HTTP_DEFAULT_PORT } from "@otel-gui/api/constants";
import tailwindcss from "@tailwindcss/vite";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  // The router plugin must run before React's.
  plugins: [tanstackRouter({ target: "react", autoCodeSplitting: true }), react(), tailwindcss()],
  // Vite would only find these when a lazy route opens, and then has to reload the page.
  optimizeDeps: {
    include: ["resizable", "tabs", "toggle", "waterfall"].map((part) => `@ui-sdk/react/${part}`),
  },
  server: { proxy: { "/api": `http://${LOOPBACK_HOST}:${OTLP_HTTP_DEFAULT_PORT}` } },
});
