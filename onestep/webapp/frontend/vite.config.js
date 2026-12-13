import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// The production build lands straight in webapp/static/, which the FastAPI
// server serves as-is: one source of truth, no copy step.
export default defineConfig({
  plugins: [react()],
  build: {
    outDir: "../static",
    emptyOutDir: true,
  },
  server: {
    proxy: {
      "/api": "http://127.0.0.1:8000",
    },
  },
  test: {
    environment: "jsdom",
  },
});
