import { defineConfig } from "vitest/config";
export default defineConfig({
  resolve: { alias: { "@": new URL("./src", import.meta.url).pathname } },
  test: { include: ["tests/**/*.test.ts"], fileParallelism: false, hookTimeout: 60_000, testTimeout: 30_000, env: { APP_SECRET: "tests-only-secret-with-at-least-32-characters" } },
});
