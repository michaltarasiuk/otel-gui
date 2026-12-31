import { LOOPBACK_HOST, OTLP_HTTP_DEFAULT_PORT } from "@otel-gui/api/constants";
import tailwindcss from "@tailwindcss/vite";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const API_ADDRESS = `http://${LOOPBACK_HOST}:${OTLP_HTTP_DEFAULT_PORT}`;
const LOCAL_APP_CHUNK_KB = 800;

export default defineConfig({
  // The router plugin must run before React's.
  plugins: [
    tanstackRouter({ target: "react", autoCodeSplitting: true }),
    react({ compiler: true }),
    tailwindcss(),
  ],
  build: { chunkSizeWarningLimit: LOCAL_APP_CHUNK_KB },
  server: { proxy: { "/api": API_ADDRESS, "/v1": API_ADDRESS } },
});
