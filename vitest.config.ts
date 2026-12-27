import { fileURLToPath } from "node:url";

import { defineConfig } from "vitest/config";

/**
 * Unit-тесты: чистая логика без сети и без браузера.
 * React-компоненты покрываются E2E-тестами в Chromium.
 */
export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  test: {
    environment: "node",
    include: ["tests/unit/**/*.test.ts"],
    restoreMocks: true,
  },
});
