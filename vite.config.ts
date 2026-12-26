import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react()],
  server: { proxy: { "/user_management": { target: "https://api.workos.com", changeOrigin: true } } },
  build: { sourcemap: true },
  test: { environment: "edge-runtime", include: ["tests/**/*.test.ts"] },
});
