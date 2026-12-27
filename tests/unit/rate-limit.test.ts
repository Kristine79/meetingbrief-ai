import { describe, expect, it } from "vitest";

import {
  InMemoryRateLimiter,
  createRateLimiterFromEnv,
  getClientRateLimitKey,
} from "@/lib/server/http/rate-limit";

function requestWithHeaders(headers: Record<string, string>): Request {
  return new Request("http://localhost:3000/api/analyze", { method: "POST", headers });
}

describe("InMemoryRateLimiter", () => {
  it("пропускает запросы в пределах лимита и отклоняет лишние", () => {
    const limiter = new InMemoryRateLimiter({ maxRequests: 3, windowMs: 60_000 });

    expect(limiter.check("client-a", 1_000)).toEqual({
      allowed: true,
      limit: 3,
      remaining: 2,
      retryAfterSeconds: 0,
    });
    expect(limiter.check("client-a", 1_100).remaining).toBe(1);
    expect(limiter.check("client-a", 1_200).remaining).toBe(0);

    const denied = limiter.check("client-a", 1_300);
    expect(denied.allowed).toBe(false);
    expect(denied.remaining).toBe(0);
    expect(denied.retryAfterSeconds).toBe(60);
  });

  it("считает окно от первого запроса и сбрасывает счётчик после его окончания", () => {
    const limiter = new InMemoryRateLimiter({ maxRequests: 1, windowMs: 1_000 });
    const startedAt = 10_000;

    expect(limiter.check("client-a", startedAt).allowed).toBe(true);
    expect(limiter.check("client-a", startedAt + 999)).toMatchObject({
      allowed: false,
      retryAfterSeconds: 1,
    });
    expect(limiter.check("client-a", startedAt + 1_000).allowed).toBe(true);
  });

  it("ведёт независимые счётчики для разных ключей", () => {
    const limiter = new InMemoryRateLimiter({ maxRequests: 1, windowMs: 1_000 });
    expect(limiter.check("client-a", 0).allowed).toBe(true);
    expect(limiter.check("client-b", 0).allowed).toBe(true);
    expect(limiter.check("client-a", 1).allowed).toBe(false);
    expect(limiter.check("client-b", 1).allowed).toBe(false);
  });

  it("ограничивает количество ключей в памяти и вытесняет самые старые", () => {
    const limiter = new InMemoryRateLimiter({ maxRequests: 2, windowMs: 60_000, maxKeys: 2 });
    limiter.check("a", 0);
    limiter.check("a", 1);
    limiter.check("b", 2);
    limiter.check("c", 3); // вытесняет "a"

    expect(limiter.check("b", 4).remaining).toBe(0);
    expect(limiter.check("a", 5)).toMatchObject({ allowed: true, remaining: 1 });
  });
});

describe("createRateLimiterFromEnv", () => {
  it("использует значения по умолчанию при отсутствии env", () => {
    const limiter = createRateLimiterFromEnv({});
    const first = limiter.check("x", 0);
    expect(first.limit).toBe(10);
    expect(first.retryAfterSeconds).toBe(0);
    for (let index = 0; index < 9; index += 1) limiter.check("x", index);
    expect(limiter.check("x", 9).retryAfterSeconds).toBe(60);
  });

  it("читает корректные значения из env", () => {
    const limiter = createRateLimiterFromEnv({
      RATE_LIMIT_MAX_REQUESTS: "3",
      RATE_LIMIT_WINDOW_MS: "2000",
    });
    const result = limiter.check("x", 0);
    expect(result.limit).toBe(3);
    // Проверяем retryAfterSeconds уже после исчерпания лимита.
    limiter.check("x", 100);
    limiter.check("x", 200);
    expect(limiter.check("x", 500).retryAfterSeconds).toBe(2);
  });

  it.each([
    ["не число", { RATE_LIMIT_MAX_REQUESTS: "много", RATE_LIMIT_WINDOW_MS: "abc" }],
    ["ноль", { RATE_LIMIT_MAX_REQUESTS: "0", RATE_LIMIT_WINDOW_MS: "0" }],
    ["слишком много", { RATE_LIMIT_MAX_REQUESTS: "99999", RATE_LIMIT_WINDOW_MS: "999999999" }],
  ])("безопасно откатывается к дефолтам при некорректном env: %s", (_name, env) => {
    const result = createRateLimiterFromEnv(env).check("x", 0);
    expect(result.limit).toBe(10);
  });
});

describe("getClientRateLimitKey", () => {
  it("на Vercel хеширует IP и не хранит его в открытом виде", () => {
    const key = getClientRateLimitKey(
      requestWithHeaders({ "x-forwarded-for": "203.0.113.77, 10.0.0.1" }),
      { VERCEL: "1" },
    );
    expect(key).toMatch(/^[0-9a-f]{16}$/);
    expect(key).not.toContain("203.0.113.77");
    expect(key).toBe(
      getClientRateLimitKey(requestWithHeaders({ "x-forwarded-for": "203.0.113.77" }), { VERCEL: "1" }),
    );
    expect(key).not.toBe(
      getClientRateLimitKey(requestWithHeaders({ "x-forwarded-for": "203.0.113.78" }), { VERCEL: "1" }),
    );
  });

  it("на Vercel использует x-real-ip приоритетнее", () => {
    const realIp = getClientRateLimitKey(
      requestWithHeaders({ "x-real-ip": "198.51.100.5", "x-forwarded-for": "203.0.113.77" }),
      { VERCEL: "1" },
    );
    const byRealOnly = getClientRateLimitKey(requestWithHeaders({ "x-real-ip": "198.51.100.5" }), { VERCEL: "1" });
    expect(realIp).toBe(byRealOnly);
  });

  it("в локальной среде не доверяет spoofed forwarded headers (SEC-01)", () => {
    const a = getClientRateLimitKey(requestWithHeaders({ "x-forwarded-for": "203.0.113.77" }), { NODE_ENV: "development" });
    const b = getClientRateLimitKey(requestWithHeaders({ "x-forwarded-for": "198.51.100.5" }), { NODE_ENV: "development" });
    const c = getClientRateLimitKey(requestWithHeaders({}), { NODE_ENV: "development" });
    expect(a).toBe(b);
    expect(a).toBe(c);
  });

  it("возвращает стабильный ключ при неизвестном IP на Vercel", () => {
    const first = getClientRateLimitKey(requestWithHeaders({}), { VERCEL: "1" });
    const second = getClientRateLimitKey(requestWithHeaders({}), { VERCEL: "1" });
    expect(first).toBe(second);
  });
});
