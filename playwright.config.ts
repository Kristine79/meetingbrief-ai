import { defineConfig, devices } from "@playwright/test";

// Dedicated mock server. Never reuse or reuse live server state/process.
const PORT = Number(process.env.E2E_PORT ?? 3100);
const baseURL = `http://localhost:${PORT}`;

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: false,
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  webServer: {
    command: `npx next dev --port ${PORT}`,
    url: baseURL,
    // Чистый mock-процесс: live-сервер на 3200 никогда не переиспользуется.
    reuseExistingServer: false,
    timeout: 120_000,
    env: {
      ...process.env,
      ENABLE_MOCK_LLM: "true",
      LLM_FALLBACK_PROVIDER: "",
      LLM_PROVIDER: "",
      LLM_MODEL: "",
      LLM_BASE_URL: "",
      LLM_API_KEY: "",
      DAHL_API_KEY: "",
      SUPERTOKEN_API_KEY: "",
      RATE_LIMIT_BACKEND: "memory",
      UPSTASH_REDIS_REST_URL: "",
      UPSTASH_REDIS_REST_TOKEN: "",
      BUDGET_KEY_PREFIX: "mb_e2e",
      RATE_LIMIT_MAX_REQUESTS: "100",
      RATE_LIMIT_WINDOW_MS: "60000",
      RATE_LIMIT_IP_PER_MINUTE: "100",
      RATE_LIMIT_IP_PER_DAY: "1000",
      RATE_LIMIT_GLOBAL_PER_DAY: "1000",
      AI_MAX_CONCURRENT: "10",
      AI_REQUESTS_ENABLED: "true",
      AI_DAILY_TOKEN_BUDGET: "100000",
      AI_RESERVED_OUTPUT_TOKENS: "5120",
      LLM_MAX_OUTPUT_TOKENS: "4096",
    },
  },
});
