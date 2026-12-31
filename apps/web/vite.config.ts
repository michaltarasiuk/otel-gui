import { LOOPBACK_HOST, OTLP_HTTP_DEFAULT_PORT } from "@otel-gui/api/constants";
import tailwindcss from "@tailwindcss/vite";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const API_ADDRESS = `http://${LOOPBACK_HOST}:${OTLP_HTTP_DEFAULT_PORT}`;

export default defineConfig({
  // The router plugin must run before React's.
  plugins: [
    tanstackRouter({ target: "react", autoCodeSplitting: true }),
    react({ compiler: true }),
    tailwindcss(),
  ],
  // It runs on the same computer, so splitting further saves nothing.
  build: { chunkSizeWarningLimit: 800 },
  server: { proxy: { "/api": API_ADDRESS, "/v1": API_ADDRESS } },
});
