/// <reference types="vitest/config" />
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { VitePWA } from "vite-plugin-pwa";
import { manifest, navigateFallbackDenylist, precachePatterns } from "./src/pwa-manifest.ts";

// Where `pnpm dev` sends `/api`: the backend on 8000 unless `KAIROS_API_TARGET` says otherwise.
// The UI demo runs its scratch backend on 8001, so a demo can never reach the real container.
// (The frontend has no Node types on purpose, so `process` is read through `globalThis`.)
const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env;
const apiTarget = env?.KAIROS_API_TARGET ?? "http://127.0.0.1:8000";

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: "autoUpdate",
      manifest,
      workbox: { globPatterns: precachePatterns, navigateFallbackDenylist },
    }),
  ],
  server: { proxy: { "/api": apiTarget, "/mcp": apiTarget } },
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["./vitest.setup.ts"],
    // Without this Vitest empties stylesheets, even when imported with `?raw`.
    css: true,
  },
});
