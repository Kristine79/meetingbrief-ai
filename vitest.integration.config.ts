import { fileURLToPath } from "node:url";

import { defineConfig } from "vitest/config";

/**
 * Интеграционные тесты: HTTP-обработчик /api/analyze с mock- или fake-провайдером.
 * Реальные сетевые запросы к LLM не выполняются.
 */
export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  test: {
    environment: "node",
    include: ["tests/integration/**/*.test.ts"],
    restoreMocks: true,
    testTimeout: 10_000,
  },
});
