import { createHash } from "node:crypto";

import {
  DEFAULT_RATE_LIMIT_MAX_REQUESTS,
  DEFAULT_RATE_LIMIT_WINDOW_MS,
  MAX_RATE_LIMIT_MAX_REQUESTS,
  MAX_RATE_LIMIT_WINDOW_MS,
  MIN_RATE_LIMIT_MAX_REQUESTS,
  MIN_RATE_LIMIT_WINDOW_MS,
} from "@/lib/shared/constants";

export interface RateLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  retryAfterSeconds: number;
}

interface Bucket {
  count: number;
  resetAt: number;
}

export interface InMemoryRateLimiterOptions {
  maxRequests: number;
  windowMs: number;
  maxKeys?: number;
}

/**
 * Простой fixed-window limiter в памяти процесса.
 * ВАЖНО: в serverless (Vercel) каждый инстанс имеет свой счётчик,
 * поэтому это защита от случайного/одиночного злоупотребления в MVP,
 * а не глобальный лимит квоты. Для публичного production нужно внешнее
 * хранилище (например, Upstash/Vercel KV) или edge-защита — см. docs/THREAT_MODEL.md.
 */
export class InMemoryRateLimiter {
  private readonly buckets = new Map<string, Bucket>();
  private readonly maxRequests: number;
  private readonly windowMs: number;
  private readonly maxKeys: number;

  constructor(options: InMemoryRateLimiterOptions) {
    this.maxRequests = options.maxRequests;
    this.windowMs = options.windowMs;
    this.maxKeys = options.maxKeys ?? 5_000;
  }

  private makeRoom(now: number): void {
    if (this.buckets.size < this.maxKeys) return;

    for (const [key, bucket] of this.buckets) {
      if (bucket.resetAt <= now) this.buckets.delete(key);
    }

    while (this.buckets.size >= this.maxKeys) {
      const oldestKey = this.buckets.keys().next().value;
      if (oldestKey === undefined) break;
      this.buckets.delete(oldestKey);
    }
  }

  check(key: string, now: number = Date.now()): RateLimitResult {
    const existing = this.buckets.get(key);
    let bucket: Bucket | undefined = existing && existing.resetAt > now ? existing : undefined;

    if (!bucket) {
      if (existing) this.buckets.delete(key);
      this.makeRoom(now);
      bucket = { count: 0, resetAt: now + this.windowMs };
      this.buckets.set(key, bucket);
    }

    if (bucket.count >= this.maxRequests) {
      return {
        allowed: false,
        limit: this.maxRequests,
        remaining: 0,
        retryAfterSeconds: Math.max(1, Math.ceil((bucket.resetAt - now) / 1_000)),
      };
    }

    bucket.count += 1;
    return {
      allowed: true,
      limit: this.maxRequests,
      remaining: Math.max(0, this.maxRequests - bucket.count),
      retryAfterSeconds: 0,
    };
  }
}

function parseBoundedInteger(
  rawValue: string | undefined,
  fallback: number,
  min: number,
  max: number,
): number {
  if (rawValue === undefined || !/^\d+$/.test(rawValue.trim())) return fallback;
  const parsed = Number(rawValue.trim());
  if (!Number.isSafeInteger(parsed) || parsed < min || parsed > max) return fallback;
  return parsed;
}

export function createRateLimiterFromEnv(
  env: Readonly<Record<string, string | undefined>> = process.env,
): InMemoryRateLimiter {
  return new InMemoryRateLimiter({
    maxRequests: parseBoundedInteger(
      env.RATE_LIMIT_MAX_REQUESTS,
      DEFAULT_RATE_LIMIT_MAX_REQUESTS,
      MIN_RATE_LIMIT_MAX_REQUESTS,
      MAX_RATE_LIMIT_MAX_REQUESTS,
    ),
    windowMs: parseBoundedInteger(
      env.RATE_LIMIT_WINDOW_MS,
      DEFAULT_RATE_LIMIT_WINDOW_MS,
      MIN_RATE_LIMIT_WINDOW_MS,
      MAX_RATE_LIMIT_WINDOW_MS,
    ),
  });
}

/**
 * Ключ для limiter — усечённый SHA-256 от IP. Сырой IP не хранится в памяти
 * и не попадает в логи. Заголовкам доверяем только как эвристике для MVP:
 * за обратным прокси Vercel x-forwarded-for задаётся платформой.
 */
function isValidIp(value: string): boolean {
  const ipv4 = /^(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)$/;
  const ipv6 = /^[a-fA-F0-9:]+$/;
  return (ipv4.test(value) || (ipv6.test(value) && value.includes(":"))) && value.length <= 64;
}
function firstValidIp(headerValue: string | null): string | null {
  if (!headerValue) return null;
  for (const part of headerValue.split(",")) {
    const v = part.trim();
    if (v && isValidIp(v)) return v;
  }
  return null;
}
/**
 * Ключ для limiter. На Vercel доверяем platform-заголовкам (x-real-ip / x-forwarded-for).
 * В локальной/тестовой среде по умолчанию не доверяем forwarded headers (анти-спуфинг),
 * чтобы нельзя было обходить лимит подменой заголовков. Для prod outside Vercel можно
 * явно включить TRUST_PROXY_HEADERS=true только за доверенным proxy.
 */
export function getClientRateLimitKey(
  request: Request,
  env: Readonly<Record<string, string | undefined>> = process.env,
): string {
  const onVercel = env.VERCEL === "1" || !!env.VERCEL_ENV;
  const trustProxyHeaders = onVercel || env.TRUST_PROXY_HEADERS === "true";
  let raw = "local";
  if (trustProxyHeaders) {
    raw =
      firstValidIp(request.headers.get("x-real-ip")) ??
      firstValidIp(request.headers.get("x-forwarded-for")) ??
      "unknown";
  }
  return createHash("sha256").update(raw).digest("hex").slice(0, 16);
}
