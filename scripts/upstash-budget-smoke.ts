/**
 * Controlled Upstash smoke for budget guard (P0.5.7 / B1 preparation).
 *
 * Safety:
 * - Does NOT run automatically.
 * - Uses isolated BUDGET_KEY_PREFIX (default: mb:smoke:<timestamp>).
 * - Does NOT use FLUSHDB and does NOT delete non-smoke keys.
 * - No external LLM calls.
 *
 * Run manually only after quota/cost/env confirmation:
 *   npx tsx scripts/upstash-budget-smoke.ts
 */
import { createBudgetGuard } from "../src/lib/server/http/budget-guard";

function reqEnv(name: string): string {
  const v = process.env[name]?.trim();
  if (!v) throw new Error(`Missing ${name}`);
  return v;
}

async function main() {
  const url = reqEnv("UPSTASH_REDIS_REST_URL");
  const token = reqEnv("UPSTASH_REDIS_REST_TOKEN");
  const prefix = (process.env.BUDGET_KEY_PREFIX || `mb:smoke:${Date.now()}`).trim();
  if (!prefix.startsWith("mb:smoke:")) {
    throw new Error("BUDGET_KEY_PREFIX must start with 'mb:smoke:' for safety");
  }

  const baseEnv = {
    NODE_ENV: "production",
    VERCEL: "1",
    RATE_LIMIT_BACKEND: "upstash",
    UPSTASH_REDIS_REST_URL: url,
    UPSTASH_REDIS_REST_TOKEN: token,
    BUDGET_KEY_PREFIX: prefix,
    AI_REQUESTS_ENABLED: "true",
    AI_DAILY_TOKEN_BUDGET: "100000",
    LLM_PROVIDER: process.env.LLM_PROVIDER || "dahl",
    AI_RESERVED_OUTPUT_TOKENS: "4096",
    LLM_MAX_OUTPUT_TOKENS: "4096",
    AI_ESTIMATED_TOKENS_PER_REQUEST: "100",
    RATE_LIMIT_IP_PER_MINUTE: "2",
    RATE_LIMIT_IP_PER_DAY: "10",
    RATE_LIMIT_GLOBAL_PER_DAY: "10",
    AI_MAX_CONCURRENT: "1",
    AI_CONCURRENCY_LEASE_SECONDS: "30",
    AI_CIRCUIT_FAILURE_THRESHOLD: "2",
    AI_CIRCUIT_WINDOW_SECONDS: "120",
    AI_CIRCUIT_OPEN_SECONDS: "60",
  } as const;

  const results: Array<{ name: string; ok: boolean; detail?: string }> = [];
  const record = (name: string, ok: boolean, detail?: string) => {
    results.push({ name, ok, detail });
    console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? ` — ${detail}` : ""}`);
  };

  // 1) Per-IP minute limit
  {
    const guard = createBudgetGuard(baseEnv);
    const a = await guard.checkAndReserve({ clientKey: "ip-a", now: 1000, estimatedTokens: 100 });
    await a.reservation?.release("success", 1001);
    const b = await guard.checkAndReserve({ clientKey: "ip-a", now: 1002, estimatedTokens: 100 });
    await b.reservation?.release("success", 1003);
    const c = await guard.checkAndReserve({ clientKey: "ip-a", now: 1004, estimatedTokens: 100 });
    record("per-ip minute limit", !c.allowed && c.reason === "rate_limit_ip_minute", `reason=${String(c.reason)} retryAfter=${String(c.retryAfterSeconds)}`);
  }

  // 2) Global day limit
  {
    const guard = createBudgetGuard({ ...baseEnv, RATE_LIMIT_IP_PER_MINUTE: "10", RATE_LIMIT_GLOBAL_PER_DAY: "1", AI_MAX_CONCURRENT: "5", BUDGET_KEY_PREFIX: `${prefix}:g` });
    const a = await guard.checkAndReserve({ clientKey: "ip-g1", now: 2000, estimatedTokens: 100 });
    await a.reservation?.release("success", 2001);
    const b = await guard.checkAndReserve({ clientKey: "ip-g2", now: 2002, estimatedTokens: 100 });
    record("global day limit", !b.allowed && b.reason === "rate_limit_global_day", `reason=${String(b.reason)}`);
  }

  // 3) Token reservation / release (budget)
  {
    const guard = createBudgetGuard({ ...baseEnv, RATE_LIMIT_IP_PER_MINUTE: "10", AI_DAILY_TOKEN_BUDGET: "150", AI_MAX_CONCURRENT: "5", BUDGET_KEY_PREFIX: `${prefix}:t` });
    const a = await guard.checkAndReserve({ clientKey: "ip-t1", now: 3000, estimatedTokens: 100 });
    await a.reservation?.release("success", 3001);
    const b = await guard.checkAndReserve({ clientKey: "ip-t1", now: 3002, estimatedTokens: 100 });
    record("token budget reservation", !b.allowed && b.reason === "rate_limit_global_day", `reason=${String(b.reason)} remaining=${String(b.remaining)}`);
  }

  // 4) Concurrency + release
  {
    const guard = createBudgetGuard({ ...baseEnv, RATE_LIMIT_IP_PER_MINUTE: "10", AI_MAX_CONCURRENT: "1", BUDGET_KEY_PREFIX: `${prefix}:c` });
    const a = await guard.checkAndReserve({ clientKey: "ip-c1", now: 4000, estimatedTokens: 100 });
    const b = await guard.checkAndReserve({ clientKey: "ip-c2", now: 4001, estimatedTokens: 100 });
    await a.reservation?.release("success", 4002);
    const c = await guard.checkAndReserve({ clientKey: "ip-c2", now: 4003, estimatedTokens: 100 });
    await c.reservation?.release("success", 4004);
    record("concurrency limit + release", a.allowed && !b.allowed && b.reason === "concurrency_limit" && c.allowed, `b.reason=${String(b.reason)}`);
  }

  // 5) Circuit breaker
  {
    const guard = createBudgetGuard({ ...baseEnv, RATE_LIMIT_IP_PER_MINUTE: "10", AI_MAX_CONCURRENT: "5", BUDGET_KEY_PREFIX: `${prefix}:cb` });
    const a = await guard.checkAndReserve({ clientKey: "ip-cb", now: 5000, estimatedTokens: 100 });
    await a.reservation?.release("error", 5000);
    const b = await guard.checkAndReserve({ clientKey: "ip-cb", now: 5001, estimatedTokens: 100 });
    await b.reservation?.release("timeout", 5001);
    const c = await guard.checkAndReserve({ clientKey: "ip-cb", now: 5002, estimatedTokens: 100 });
    record("circuit breaker opens", !c.allowed && c.reason === "circuit_open", `reason=${String(c.reason)} retryAfter=${String(c.retryAfterSeconds)}`);
  }

  // 6) Kill switch
  {
    const guard = createBudgetGuard({ ...baseEnv, AI_REQUESTS_ENABLED: "false", BUDGET_KEY_PREFIX: `${prefix}:ks` });
    const a = await guard.checkAndReserve({ clientKey: "ip-ks", now: 6000, estimatedTokens: 100 });
    record("kill switch", !a.allowed && a.reason === "disabled", `reason=${String(a.reason)}`);
  }

  // 7) Fail-closed invalid config (missing budget in public mode)
  {
    const guard = createBudgetGuard({ ...baseEnv, BUDGET_KEY_PREFIX: `${prefix}:cfg`, AI_DAILY_TOKEN_BUDGET: "" });
    const a = await guard.checkAndReserve({ clientKey: "ip-cfg", now: 7000, estimatedTokens: 100 });
    record("fail-closed invalid config", !a.allowed && a.reason === "invalid_config", `reason=${String(a.reason)}`);
  }

  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} PASS`);
  console.log(`Smoke key prefix: ${prefix} (TTL-based; no FLUSHDB, no non-smoke deletes)`);
  if (failed.length) process.exit(1);
}

main().catch((e) => {
  console.error("SMOKE ERROR", e instanceof Error ? e.message : e);
  process.exit(1);
});
