import { describe, expect, it, vi } from "vitest";

import {
  createBudgetGuard,
  estimateReservedTokens,
  getClientBudgetKey,
} from "@/lib/server/http/budget-guard";

function env(overrides: Record<string, string> = {}) {
  return {
    NODE_ENV: "development",
    AI_REQUESTS_ENABLED: "true",
    RATE_LIMIT_BACKEND: "memory",
    RATE_LIMIT_IP_PER_MINUTE: "2",
    RATE_LIMIT_IP_PER_DAY: "3",
    RATE_LIMIT_GLOBAL_PER_DAY: "5",
    AI_MAX_CONCURRENT: "1",
    AI_CONCURRENCY_LEASE_SECONDS: "60",
    AI_CIRCUIT_FAILURE_THRESHOLD: "2",
    AI_CIRCUIT_WINDOW_SECONDS: "120",
    AI_CIRCUIT_OPEN_SECONDS: "120",
    ...overrides,
  };
}

describe("budget guard (memory)", () => {
  it("allows request within limits and releases concurrency slot", async () => {
    const guard = createBudgetGuard(env());
    const first = await guard.checkAndReserve({ clientKey: "ip1", now: 1000 });
    expect(first.allowed).toBe(true);
    expect(first.reservation).toBeTruthy();

    // concurrent second request blocked while first is reserved
    const blocked = await guard.checkAndReserve({ clientKey: "ip2", now: 1001 });
    expect(blocked.allowed).toBe(false);
    expect(blocked.reason).toBe("concurrency_limit");

    await first.reservation?.release("success");
    const afterRelease = await guard.checkAndReserve({ clientKey: "ip2", now: 1002 });
    expect(afterRelease.allowed).toBe(true);
    await afterRelease.reservation?.release("success");
  });

  it("enforces per-IP minute limit", async () => {
    const guard = createBudgetGuard(env({ RATE_LIMIT_IP_PER_MINUTE: "1", AI_MAX_CONCURRENT: "5" }));
    const a = await guard.checkAndReserve({ clientKey: "ip1", now: 1000 });
    expect(a.allowed).toBe(true);
    await a.reservation?.release("success");
    const b = await guard.checkAndReserve({ clientKey: "ip1", now: 2000 });
    expect(b.allowed).toBe(false);
    expect(b.reason).toBe("rate_limit_ip_minute");
  });

  it("enforces per-IP day limit", async () => {
    const guard = createBudgetGuard(
      env({ RATE_LIMIT_IP_PER_MINUTE: "10", RATE_LIMIT_IP_PER_DAY: "1", AI_MAX_CONCURRENT: "5" }),
    );
    const a = await guard.checkAndReserve({ clientKey: "ip1", now: 1000 });
    expect(a.allowed).toBe(true);
    await a.reservation?.release("success");
    const b = await guard.checkAndReserve({ clientKey: "ip1", now: 2000 });
    expect(b.allowed).toBe(false);
    expect(b.reason).toBe("rate_limit_ip_day");
  });

  it("enforces global day limit", async () => {
    const guard = createBudgetGuard(
      env({
        RATE_LIMIT_IP_PER_MINUTE: "10",
        RATE_LIMIT_IP_PER_DAY: "10",
        RATE_LIMIT_GLOBAL_PER_DAY: "1",
        AI_MAX_CONCURRENT: "5",
      }),
    );
    const a = await guard.checkAndReserve({ clientKey: "ip1", now: 1000 });
    expect(a.allowed).toBe(true);
    await a.reservation?.release("success");
    const b = await guard.checkAndReserve({ clientKey: "ip2", now: 2000 });
    expect(b.allowed).toBe(false);
    expect(b.reason).toBe("rate_limit_global_day");
  });

  it("opens circuit after repeated failures and blocks until window passes", async () => {
    const guard = createBudgetGuard(
      env({
        RATE_LIMIT_IP_PER_MINUTE: "10",
        RATE_LIMIT_IP_PER_DAY: "10",
        RATE_LIMIT_GLOBAL_PER_DAY: "10",
        AI_MAX_CONCURRENT: "5",
        AI_CIRCUIT_FAILURE_THRESHOLD: "2",
        AI_CIRCUIT_OPEN_SECONDS: "60",
      }),
    );
    const a = await guard.checkAndReserve({ clientKey: "ip1", now: 1000 });
    await a.reservation?.release("error", 1000);
    const b = await guard.checkAndReserve({ clientKey: "ip1", now: 2000 });
    await b.reservation?.release("timeout", 2000);

    const blocked = await guard.checkAndReserve({ clientKey: "ip1", now: 3000 });
    expect(blocked.allowed).toBe(false);
    expect(blocked.reason).toBe("circuit_open");
    expect(blocked.retryAfterSeconds).toBeGreaterThan(0);

    const afterOpen = await guard.checkAndReserve({ clientKey: "ip1", now: 70_000 });
    expect(afterOpen.allowed).toBe(true);
    await afterOpen.reservation?.release("success", 70_000);
  });

  it("kill switch blocks requests", async () => {
    const guard = createBudgetGuard(env({ AI_REQUESTS_ENABLED: "false" }));
    const res = await guard.checkAndReserve({ clientKey: "ip1", now: 1000 });
    expect(res.allowed).toBe(false);
    expect(res.reason).toBe("disabled");
  });

  it("fails closed in production when upstash is not configured (budget valid)", async () => {
    const guard = createBudgetGuard({
      NODE_ENV: "production",
      AI_REQUESTS_ENABLED: "true",
      AI_DAILY_TOKEN_BUDGET: "100000",
      AI_RESERVED_OUTPUT_TOKENS: "5120",
      LLM_MAX_OUTPUT_TOKENS: "4096",
    });
    const res = await guard.checkAndReserve({ clientKey: "ip1", now: 1000 });
    expect(res.allowed).toBe(false);
    expect(res.reason).toBe("backend_unavailable");
  });

  it("fails closed when upstash backend selected but request fails", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("network down"));
    const guard = createBudgetGuard({
      NODE_ENV: "production",
      RATE_LIMIT_BACKEND: "upstash",
      UPSTASH_REDIS_REST_URL: "https://example.upstash.io",
      UPSTASH_REDIS_REST_TOKEN: "token",
      AI_DAILY_TOKEN_BUDGET: "100000",
      AI_RESERVED_OUTPUT_TOKENS: "5120",
      LLM_MAX_OUTPUT_TOKENS: "4096",
    });
    const res = await guard.checkAndReserve({ clientKey: "ip1", now: 1000 });
    expect(res.allowed).toBe(false);
    expect(res.reason).toBe("backend_unavailable");
    fetchMock.mockRestore();
  });

  it("enforces daily token budget (conservative reservation)", async () => {
    const guard = createBudgetGuard(
      env({
        RATE_LIMIT_IP_PER_MINUTE: "10",
        RATE_LIMIT_IP_PER_DAY: "10",
        RATE_LIMIT_GLOBAL_PER_DAY: "10",
        AI_MAX_CONCURRENT: "10",
        AI_DAILY_TOKEN_BUDGET: "5000",
        AI_ESTIMATED_TOKENS_PER_REQUEST: "3000",
      }),
    );
    const a = await guard.checkAndReserve({ clientKey: "ip1", now: 1000 });
    expect(a.allowed).toBe(true);
    await a.reservation?.release("success", 1000);
    const b = await guard.checkAndReserve({ clientKey: "ip1", now: 2000 });
    expect(b.allowed).toBe(false);
    expect(b.reason).toBe("rate_limit_global_day");
  });

  it("SEC-01: in local mode ignores spoofed x-forwarded-for (shared local bucket)", () => {
    const a = getClientBudgetKey(
      new Request("http://localhost", { headers: { "x-forwarded-for": "1.2.3.4" } }),
      { NODE_ENV: "development" },
    );
    const b = getClientBudgetKey(
      new Request("http://localhost", { headers: { "x-forwarded-for": "9.9.9.9" } }),
      { NODE_ENV: "development" },
    );
    expect(a).toBe(b);
  });

  it("SEC-01: on Vercel trusts platform x-real-ip and separates users", () => {
    const a = getClientBudgetKey(
      new Request("http://localhost", {
        headers: { "x-real-ip": "1.2.3.4", "x-forwarded-for": "9.9.9.9" },
      }),
      { VERCEL: "1" },
    );
    const b = getClientBudgetKey(
      new Request("http://localhost", {
        headers: { "x-real-ip": "9.9.9.9", "x-forwarded-for": "1.2.3.4" },
      }),
      { VERCEL: "1" },
    );
    expect(a).not.toBe(b);
  });

  it("SEC-01: malformed forwarded ip falls back safely", () => {
    const k = getClientBudgetKey(
      new Request("http://localhost", { headers: { "x-real-ip": "not-an-ip" } }),
      { VERCEL: "1" },
    );
    const unknown = getClientBudgetKey(new Request("http://localhost"), { VERCEL: "1" });
    expect(k).toBe(unknown);
  });

  it("SEC-03: token estimate grows for larger/cyrillic transcripts", () => {
    const shortLatin = estimateReservedTokens("Hello team", {
      AI_ESTIMATED_TOKENS_PER_REQUEST: "100",
    });
    const longCyr = estimateReservedTokens("Договорились ".repeat(500), {
      AI_ESTIMATED_TOKENS_PER_REQUEST: "100",
    });
    expect(longCyr).toBeGreaterThan(shortLatin);
    expect(longCyr).toBeGreaterThan(1000);
  });

  it('B2: fails closed in public/production mode when daily token budget is missing', async () => {
    const guard = createBudgetGuard({
      NODE_ENV: 'production',
      VERCEL: '1',
      AI_REQUESTS_ENABLED: 'true',
      UPSTASH_REDIS_REST_URL: 'https://example.upstash.io',
      UPSTASH_REDIS_REST_TOKEN: 'token',
      // AI_DAILY_TOKEN_BUDGET missing
    });
    const res = await guard.checkAndReserve({ clientKey: 'ip1', now: 1000 });
    expect(res.allowed).toBe(false);
    expect(res.reason).toBe('invalid_config');
  });

  it('B2: fails closed in public mode when daily token budget is zero/negative/invalid', async () => {
    for (const bad of ['0', '-1', 'abc', '10.5']) {
      const guard = createBudgetGuard({
        NODE_ENV: 'production',
        VERCEL: '1',
        AI_REQUESTS_ENABLED: 'true',
        UPSTASH_REDIS_REST_URL: 'https://example.upstash.io',
        UPSTASH_REDIS_REST_TOKEN: 'token',
        AI_DAILY_TOKEN_BUDGET: bad,
      });
      const res = await guard.checkAndReserve({ clientKey: 'ip1', now: 1000 });
      expect(res.allowed).toBe(false);
      expect(res.reason).toBe('invalid_config');
    }
  });

  it('B2: allows safe disable via kill switch even if budget is invalid/missing in public mode', async () => {
    const guard = createBudgetGuard({
      NODE_ENV: 'production',
      VERCEL: '1',
      AI_REQUESTS_ENABLED: 'false',
      RATE_LIMIT_BACKEND: 'memory',
      // budget missing
    });
    const res = await guard.checkAndReserve({ clientKey: 'ip1', now: 1000 });
    expect(res.allowed).toBe(false);
    expect(res.reason).toBe('disabled');
  });

  it('B2: valid positive budget in public mode is accepted (config path)', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({ result: [1, 'ok', 0, 4, 5, 'rid1'] }),
    } as unknown as Response);
    const guard = createBudgetGuard({
      NODE_ENV: 'production',
      VERCEL: '1',
      AI_REQUESTS_ENABLED: 'true',
      UPSTASH_REDIS_REST_URL: 'https://example.upstash.io',
      UPSTASH_REDIS_REST_TOKEN: 'token',
      AI_DAILY_TOKEN_BUDGET: '100000',
      AI_RESERVED_OUTPUT_TOKENS: '5120',
      LLM_MAX_OUTPUT_TOKENS: '4096',
    });
    const res = await guard.checkAndReserve({ clientKey: 'ip1', now: 1000 });
    expect(res.allowed).toBe(true);
    expect(res.reason).toBeUndefined();
    fetchMock.mockRestore();
  });

  it('B3: fails closed when AI_RESERVED_OUTPUT_TOKENS is less than LLM_MAX_OUTPUT_TOKENS', async () => {
    const guard = createBudgetGuard({
      NODE_ENV: 'production',
      VERCEL: '1',
      AI_REQUESTS_ENABLED: 'true',
      UPSTASH_REDIS_REST_URL: 'https://example.upstash.io',
      UPSTASH_REDIS_REST_TOKEN: 'token',
      AI_DAILY_TOKEN_BUDGET: '100000',
      LLM_MAX_OUTPUT_TOKENS: '4096',
      AI_RESERVED_OUTPUT_TOKENS: '2048',
    });
    const res = await guard.checkAndReserve({ clientKey: 'ip1', now: 1000 });
    expect(res.allowed).toBe(false);
    expect(res.reason).toBe('invalid_config');
  });

  it('B3: fails closed when output reserve / llm max output values are invalid', async () => {
    for (const [reserve, maxOut] of [['abc', '4096'], ['4096', 'nope'], ['-1', '4096']]) {
      const guard = createBudgetGuard({
        NODE_ENV: 'production',
        VERCEL: '1',
        AI_REQUESTS_ENABLED: 'true',
        UPSTASH_REDIS_REST_URL: 'https://example.upstash.io',
        UPSTASH_REDIS_REST_TOKEN: 'token',
        AI_DAILY_TOKEN_BUDGET: '100000',
        AI_RESERVED_OUTPUT_TOKENS: reserve,
        LLM_MAX_OUTPUT_TOKENS: maxOut,
      });
      const res = await guard.checkAndReserve({ clientKey: 'ip1', now: 1000 });
      expect(res.allowed).toBe(false);
      expect(res.reason).toBe('invalid_config');
    }
  });

  it('B3: reservation estimate includes output reserve and respects floor', async () => {
    const est = estimateReservedTokens('short text', {
      AI_ESTIMATED_TOKENS_PER_REQUEST: '100',
      AI_RESERVED_OUTPUT_TOKENS: '4096',
      AI_PROMPT_OVERHEAD_TOKENS: '1200',
    });
    // short input (~4 tokens) + overhead (1200) + output reserve (4096)
    expect(est).toBeGreaterThanOrEqual(4 + 1200 + 4096);
    expect(est).toBeGreaterThanOrEqual(100); // floor also respected
  });

  it('B3: fails closed for reasoning provider when reserve has no safety margin above max output', async () => {
    const guard = createBudgetGuard({
      NODE_ENV: 'production',
      VERCEL: '1',
      AI_REQUESTS_ENABLED: 'true',
      UPSTASH_REDIS_REST_URL: 'https://example.upstash.io',
      UPSTASH_REDIS_REST_TOKEN: 'token',
      AI_DAILY_TOKEN_BUDGET: '100000',
      LLM_PROVIDER: 'groq',
      LLM_MAX_OUTPUT_TOKENS: '4096',
      AI_RESERVED_OUTPUT_TOKENS: '4096',
    });
    const res = await guard.checkAndReserve({ clientKey: 'ip1', now: 1000 });
    expect(res.allowed).toBe(false);
    expect(res.reason).toBe('invalid_config');
  });
  it('B3: allows non-reasoning provider when reserve equals max output', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({ result: [1, 'ok', 0, 4, 5, 'rid1'] }),
    } as unknown as Response);
    const guard = createBudgetGuard({
      NODE_ENV: 'production',
      VERCEL: '1',
      AI_REQUESTS_ENABLED: 'true',
      UPSTASH_REDIS_REST_URL: 'https://example.upstash.io',
      UPSTASH_REDIS_REST_TOKEN: 'token',
      AI_DAILY_TOKEN_BUDGET: '100000',
      LLM_PROVIDER: 'dahl',
      LLM_MAX_OUTPUT_TOKENS: '4096',
      AI_RESERVED_OUTPUT_TOKENS: '4096',
    });
    const res = await guard.checkAndReserve({ clientKey: 'ip1', now: 1000 });
    expect(res.allowed).toBe(true);
    fetchMock.mockRestore();
  });
  it('B3: fallback reasoning provider is considered (fail-closed when margin insufficient)', async () => {
    const guard = createBudgetGuard({
      NODE_ENV: 'production',
      VERCEL: '1',
      AI_REQUESTS_ENABLED: 'true',
      UPSTASH_REDIS_REST_URL: 'https://example.upstash.io',
      UPSTASH_REDIS_REST_TOKEN: 'token',
      AI_DAILY_TOKEN_BUDGET: '100000',
      LLM_PROVIDER: 'dahl',
      LLM_FALLBACK_PROVIDER: 'groq',
      LLM_MAX_OUTPUT_TOKENS: '4096',
      AI_RESERVED_OUTPUT_TOKENS: '4096',
    });
    const res = await guard.checkAndReserve({ clientKey: 'ip1', now: 1000 });
    expect(res.allowed).toBe(false);
    expect(res.reason).toBe('invalid_config');
  });
});

