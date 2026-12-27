import { createHash } from "node:crypto";


export type BudgetReason =
  | "disabled"
  | "invalid_config"
  | "rate_limit_ip_minute"
  | "rate_limit_ip_day"
  | "rate_limit_global_day"
  | "concurrency_limit"
  | "backend_unavailable"
  | "circuit_open";

export interface BudgetDecision {
  allowed: boolean;
  reason?: BudgetReason;
  retryAfterSeconds?: number;
  limit?: number;
  remaining?: number;
}

export interface BudgetReservation {
  release: (outcome: "success" | "error" | "timeout" | "rate_limit", now?: number) => Promise<void>;
}

export interface BudgetGuard {
  checkAndReserve(input: {
    clientKey: string;
    now?: number;
    estimatedTokens?: number;
  }): Promise<BudgetDecision & { reservation?: BudgetReservation }>;
}

type Env = Readonly<Record<string, string | undefined>>;

function readInt(env: Env, name: string, fallback: number, min: number, max: number): number {
  const raw = env[name];
  if (raw === undefined || !/^\d+$/.test(raw.trim())) return fallback;
  const n = Number(raw.trim());
  if (!Number.isSafeInteger(n) || n < min || n > max) return fallback;
  return n;
}

function readBool(env: Env, name: string, fallback: boolean): boolean {
  const raw = env[name]?.trim().toLowerCase();
  if (raw === undefined || raw === "") return fallback;
  if (raw === "true" || raw === "1" || raw === "yes") return true;
  if (raw === "false" || raw === "0" || raw === "no") return false;
  return fallback;
}

export interface BudgetGuardConfig {
  enabled: boolean;
  perIpMinute: number;
  perIpDay: number;
  globalDay: number;
  maxConcurrent: number;
  concurrencyLeaseSeconds: number;
  circuitFailureThreshold: number;
  circuitWindowSeconds: number;
  circuitOpenSeconds: number;
  dailyTokenBudget: number; // 0 = disabled only in non-public local/test mode
  estimatedTokensPerRequest: number;
  configInvalidReason?: "invalid_config";
}

function readStrictInt(
  env: Env,
  name: string,
  min: number,
  max: number,
): { value: number | undefined; invalid: boolean } {
  const raw = env[name];
  if (raw === undefined || raw.trim() === "") return { value: undefined, invalid: false };
  if (!/^-?\d+$/.test(raw.trim())) return { value: undefined, invalid: true };
  const n = Number(raw.trim());
  if (!Number.isSafeInteger(n) || n < min || n > max) return { value: undefined, invalid: true };
  return { value: n, invalid: false };
}

function isPublicAiMode(env: Env): boolean {
  return env.NODE_ENV === "production" || env.VERCEL === "1" || !!env.VERCEL_ENV;
}

function providerUsesReasoning(providerId: string): boolean {
  // Keep in sync with server LLM provider defaults (reasoning-capable providers need output margin).
  return providerId === "groq";
}


export function loadBudgetGuardConfig(env: Env = process.env): BudgetGuardConfig {
  const enabled = readBool(env, "AI_REQUESTS_ENABLED", true);
  const dailyBudget = readStrictInt(env, "AI_DAILY_TOKEN_BUDGET", 0, 100000000);
  const outputReserve = readStrictInt(env, "AI_RESERVED_OUTPUT_TOKENS", 100, 200000);
  const llmMaxOutput = readStrictInt(env, "LLM_MAX_OUTPUT_TOKENS", 256, 16384);
  const publicMode = isPublicAiMode(env);

  let configInvalidReason: "invalid_config" | undefined;

  // B2: public AI API requires an explicit positive daily token budget.
  if (enabled && publicMode) {
    if (dailyBudget.invalid || dailyBudget.value === undefined || dailyBudget.value <= 0) {
      configInvalidReason = "invalid_config";
    }
  } else if (dailyBudget.invalid) {
    configInvalidReason = "invalid_config";
  }

  // B3: output reservation must cover configured LLM max output tokens.
  // For reasoning-capable providers in public mode, require a small safety margin (reasoning tokens consume output budget).
  const resolvedOutputReserve = outputReserve.value ?? 4096;
  const resolvedLlmMaxOutput = llmMaxOutput.value ?? 4096;
  const primaryProvider = (env.LLM_PROVIDER?.trim() || "groq").toLowerCase();
  const fallbackProvider = (env.LLM_FALLBACK_PROVIDER?.trim() || "").toLowerCase();
  const reasoningActive =
    providerUsesReasoning(primaryProvider) || (fallbackProvider ? providerUsesReasoning(fallbackProvider) : false);
  const reasoningMargin = publicMode && reasoningActive ? 256 : 0;
  const minReserve = resolvedLlmMaxOutput + reasoningMargin;
  if (outputReserve.invalid || llmMaxOutput.invalid || resolvedOutputReserve < minReserve) {
    configInvalidReason = "invalid_config";
  }

  return {
    enabled,
    perIpMinute: readInt(env, "RATE_LIMIT_IP_PER_MINUTE", 5, 1, 1000),
    perIpDay: readInt(env, "RATE_LIMIT_IP_PER_DAY", 10, 1, 100000),
    globalDay: readInt(env, "RATE_LIMIT_GLOBAL_PER_DAY", 30, 1, 1000000),
    maxConcurrent: readInt(env, "AI_MAX_CONCURRENT", 2, 1, 100),
    concurrencyLeaseSeconds: readInt(env, "AI_CONCURRENCY_LEASE_SECONDS", 60, 5, 300),
    circuitFailureThreshold: readInt(env, "AI_CIRCUIT_FAILURE_THRESHOLD", 3, 1, 100),
    circuitWindowSeconds: readInt(env, "AI_CIRCUIT_WINDOW_SECONDS", 120, 10, 3600),
    circuitOpenSeconds: readInt(env, "AI_CIRCUIT_OPEN_SECONDS", 120, 10, 3600),
    dailyTokenBudget: dailyBudget.value ?? 0,
    estimatedTokensPerRequest: readInt(env, "AI_ESTIMATED_TOKENS_PER_REQUEST", 3000, 100, 200000),
    ...(configInvalidReason ? { configInvalidReason } : {}),
  };
}

function isValidIp(value: string): boolean {
  // IPv4 or IPv6 (simple validation; enough to reject obvious spoof garbage)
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
 * Conservative token estimate for budget reservation (no heavy tokenizer dependency).
 * Uses chars/2 for non-ASCII-heavy (Cyrillic/mixed) text as a safe upper estimate,
 * chars/3 for mostly-ASCII, then adds overhead for prompt/schema/output.
 */
export function estimateReservedTokens(transcript: string, env: Env = process.env): number {
  const configuredFloor = readInt(env, "AI_ESTIMATED_TOKENS_PER_REQUEST", 3000, 100, 200000);
  const outputReserve = readInt(env, "AI_RESERVED_OUTPUT_TOKENS", 4096, 100, 200000);
  const promptOverhead = readInt(env, "AI_PROMPT_OVERHEAD_TOKENS", 1200, 100, 20000);
  const chars = transcript.length;
  const nonAscii = (transcript.match(/[^\x00-\x7F]/g) || []).length;
  const ratio = nonAscii > chars * 0.2 ? 2 : 3; // conservative for Cyrillic/mixed
  const inputTokens = Math.ceil(chars / ratio);
  const estimated = inputTokens + promptOverhead + outputReserve;
  return Math.max(configuredFloor, estimated);
}

export function getClientBudgetKey(request: Request, env: Env = process.env): string {
  const onVercel = env.VERCEL === "1" || !!env.VERCEL_ENV;
  const trustProxyHeaders = onVercel || env.TRUST_PROXY_HEADERS === "true";

  let raw = "unknown";
  if (trustProxyHeaders) {
    // Vercel sets x-real-ip / x-forwarded-for. Prefer x-real-ip as single-value platform header.
    const realIp = firstValidIp(request.headers.get("x-real-ip"));
    const fwdIp = firstValidIp(request.headers.get("x-forwarded-for"));
    raw = realIp ?? fwdIp ?? "unknown";
  } else {
    // Local/test: do not trust spoofable forwarded headers. Use shared bucket.
    raw = "local";
  }
  return createHash("sha256").update(raw).digest("hex").slice(0, 16);
}

interface Store {
  // Atomic reserve: checks limits/circuit and increments/reserves concurrency.
  reserve(args: {
    clientKey: string;
    nowMs: number;
    config: BudgetGuardConfig;
    estimatedTokens: number;
  }): Promise<BudgetDecision & { reservationId?: string }>;
  // Release concurrency slot and record outcome for circuit breaker.
  release(args: {
    clientKey: string;
    reservationId: string;
    outcome: "success" | "error" | "timeout" | "rate_limit";
    nowMs: number;
    config: BudgetGuardConfig;
  }): Promise<void>;
}

class MemoryStore implements Store {
  private minute = new Map<string, { count: number; resetAt: number }>();
  private day = new Map<string, { count: number; resetAt: number }>();
  private globalDay: { count: number; resetAt: number } | null = null;
  private globalTokensDay: { count: number; resetAt: number } | null = null;
  private inFlight = new Map<string, number>(); // reservationId -> expiresAt
  private failures: number[] = [];
  private circuitOpenUntil = 0;

  private pruneFailures(now: number, windowMs: number) {
    const cutoff = now - windowMs;
    this.failures = this.failures.filter((t) => t >= cutoff);
  }

  private hitBucket(
    map: Map<string, { count: number; resetAt: number }>,
    key: string,
    now: number,
    windowMs: number,
    limit: number,
  ) {
    const cur = map.get(key);
    const bucket = cur && cur.resetAt > now ? cur : { count: 0, resetAt: now + windowMs };
    if (bucket.count >= limit) {
      return {
        allowed: false as const,
        retryAfterSeconds: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000)),
        remaining: 0,
        limit,
      };
    }
    bucket.count += 1;
    map.set(key, bucket);
    return {
      allowed: true as const,
      retryAfterSeconds: 0,
      remaining: Math.max(0, limit - bucket.count),
      limit,
    };
  }

  async reserve(args: {
    clientKey: string;
    nowMs: number;
    config: BudgetGuardConfig;
    estimatedTokens: number;
  }) {
    const { clientKey, nowMs: now, config } = args;
    if (!config.enabled) return { allowed: false, reason: "disabled" as const };
    if (this.circuitOpenUntil > now) {
      return {
        allowed: false,
        reason: "circuit_open" as const,
        retryAfterSeconds: Math.max(1, Math.ceil((this.circuitOpenUntil - now) / 1000)),
      };
    }

    // cleanup expired in-flight leases
    for (const [id, exp] of this.inFlight) if (exp <= now) this.inFlight.delete(id);
    if (this.inFlight.size >= config.maxConcurrent) {
      return { allowed: false, reason: "concurrency_limit" as const, retryAfterSeconds: 5 };
    }

    const minute = this.hitBucket(this.minute, `ipm:${clientKey}`, now, 60_000, config.perIpMinute);
    if (!minute.allowed)
      return {
        allowed: false,
        reason: "rate_limit_ip_minute" as const,
        retryAfterSeconds: minute.retryAfterSeconds,
        limit: minute.limit,
        remaining: minute.remaining,
      };

    // day window (fixed 24h window from first request)
    const dayMs = 24 * 60 * 60 * 1000;
    const day = this.hitBucket(this.day, `ipd:${clientKey}`, now, dayMs, config.perIpDay);
    if (!day.allowed)
      return {
        allowed: false,
        reason: "rate_limit_ip_day" as const,
        retryAfterSeconds: day.retryAfterSeconds,
        limit: day.limit,
        remaining: day.remaining,
      };

    const g =
      this.globalDay && this.globalDay.resetAt > now
        ? this.globalDay
        : { count: 0, resetAt: now + dayMs };
    if (g.count >= config.globalDay)
      return {
        allowed: false,
        reason: "rate_limit_global_day" as const,
        retryAfterSeconds: Math.max(1, Math.ceil((g.resetAt - now) / 1000)),
        limit: config.globalDay,
        remaining: 0,
      };

    // Conservative token budget reservation (atomic with request reservation in this store).
    const estTokens = Math.max(
      0,
      Math.floor(args.estimatedTokens || config.estimatedTokensPerRequest),
    );
    if (config.dailyTokenBudget > 0 && estTokens > 0) {
      const t =
        this.globalTokensDay && this.globalTokensDay.resetAt > now
          ? this.globalTokensDay
          : { count: 0, resetAt: now + dayMs };
      if (t.count + estTokens > config.dailyTokenBudget) {
        return {
          allowed: false,
          reason: "rate_limit_global_day" as const,
          retryAfterSeconds: Math.max(1, Math.ceil((t.resetAt - now) / 1000)),
          limit: config.dailyTokenBudget,
          remaining: Math.max(0, config.dailyTokenBudget - t.count),
        };
      }
      t.count += estTokens;
      this.globalTokensDay = t;
    }

    g.count += 1;
    this.globalDay = g;

    const reservationId = `${now}-${Math.random().toString(16).slice(2)}`;
    this.inFlight.set(reservationId, now + config.concurrencyLeaseSeconds * 1000);
    return { allowed: true, reservationId, remaining: minute.remaining, limit: minute.limit };
  }

  async release(args: {
    reservationId: string;
    outcome: "success" | "error" | "timeout" | "rate_limit";
    nowMs: number;
    config: BudgetGuardConfig;
  }) {
    this.inFlight.delete(args.reservationId);
    if (args.outcome === "error" || args.outcome === "timeout" || args.outcome === "rate_limit") {
      this.failures.push(args.nowMs);
      this.pruneFailures(args.nowMs, args.config.circuitWindowSeconds * 1000);
      if (this.failures.length >= args.config.circuitFailureThreshold) {
        this.circuitOpenUntil = args.nowMs + args.config.circuitOpenSeconds * 1000;
        this.failures = [];
      }
    } else {
      // success slowly decays failures
      this.pruneFailures(args.nowMs, args.config.circuitWindowSeconds * 1000);
      if (this.failures.length > 0) this.failures.shift();
    }
  }
}

class UpstashStore implements Store {
  private readonly url: string;
  private readonly token: string;
  private readonly prefix: string;
  constructor(url: string, token: string, prefix = "mb") {
    this.url = url;
    this.token = token;
    this.prefix = prefix;
  }

  private async cmd(command: unknown[]): Promise<unknown> {
    const res = await fetch(this.url, {
      method: "POST",
      headers: { Authorization: `Bearer ${this.token}`, "Content-Type": "application/json" },
      body: JSON.stringify(command),
      cache: "no-store",
    });
    if (!res.ok) throw new Error(`upstash_http_${res.status}`);
    const json = (await res.json()) as { result?: unknown; error?: string };
    if (json && json.error) throw new Error("upstash_error");
    return json.result;
  }

  // Lua script for atomic reserve. Returns [allowed, reason, retryAfterSeconds, remaining, limit, reservationIdOrEmpty]
  private readonly reserveScript = `
local now=tonumber(ARGV[1])
local ip=ARGV[2]
local perMin=tonumber(ARGV[3])
local perDay=tonumber(ARGV[4])
local globalDay=tonumber(ARGV[5])
local maxConc=tonumber(ARGV[6])
local leaseMs=tonumber(ARGV[7])
local enabled=ARGV[8]
local tokenBudget=tonumber(ARGV[10] or '0')
local estTokens=tonumber(ARGV[11] or '0')
local circuitOpenUntil=tonumber(redis.call('GET', KEYS[7]) or '0')
if enabled ~= '1' then return {0,'disabled',0,0,0,''} end
if circuitOpenUntil > now then return {0,'circuit_open',math.ceil((circuitOpenUntil-now)/1000),0,0,''} end
-- concurrency (simple counter with lease timestamp marker via sorted set)
redis.call('ZREMRANGEBYSCORE', KEYS[6], '-inf', now)
local inflight=redis.call('ZCARD', KEYS[6])
if inflight >= maxConc then return {0,'concurrency_limit',5,0,maxConc,''} end
local function hit(key, windowMs, limit, reason)
  local c=tonumber(redis.call('GET', key) or '0')
  local ttl=tonumber(redis.call('PTTL', key) or '-1')
  if c >= limit then
    local retry=1
    if ttl > 0 then retry=math.ceil(ttl/1000) end
    return {0,reason,retry,0,limit}
  end
  local v=redis.call('INCR', key)
  if v == 1 then redis.call('PEXPIRE', key, windowMs) end
  ttl=tonumber(redis.call('PTTL', key) or tostring(windowMs))
  local rem=limit-v
  if rem < 0 then rem=0 end
  return {1,'ok',math.ceil(ttl/1000),rem,limit}
end
local m=hit(KEYS[1], 60000, perMin, 'rate_limit_ip_minute')
if m[1]==0 then return {0,m[2],m[3],m[4],m[5],''} end
local d=hit(KEYS[2], 86400000, perDay, 'rate_limit_ip_day')
if d[1]==0 then return {0,d[2],d[3],d[4],d[5],''} end
local g=hit(KEYS[3], 86400000, globalDay, 'rate_limit_global_day')
if g[1]==0 then return {0,g[2],g[3],g[4],g[5],''} end
if tokenBudget > 0 and estTokens > 0 then
  local t=tonumber(redis.call('GET', KEYS[4]) or '0')
  local tttl=tonumber(redis.call('PTTL', KEYS[4]) or '-1')
  if t + estTokens > tokenBudget then
    local retry=1
    if tttl > 0 then retry=math.ceil(tttl/1000) end
    return {0,'rate_limit_global_day',retry,0,tokenBudget,''}
  end
  local tv=redis.call('INCRBY', KEYS[4], estTokens)
  if tv == estTokens then redis.call('PEXPIRE', KEYS[4], 86400000) end
end
local rid=tostring(now)..'-'..ARGV[9]
redis.call('ZADD', KEYS[6], now+leaseMs, rid)
redis.call('PEXPIRE', KEYS[6], leaseMs)
return {1,'ok',0,m[4],m[5],rid}
`;

  private readonly releaseScript = `
local now=tonumber(ARGV[1])
local rid=ARGV[2]
local outcome=ARGV[3]
local windowMs=tonumber(ARGV[4])
local threshold=tonumber(ARGV[5])
local openMs=tonumber(ARGV[6])
redis.call('ZREM', KEYS[1], rid)
if outcome == 'error' or outcome == 'timeout' or outcome == 'rate_limit' then
  redis.call('ZADD', KEYS[2], now, tostring(now)..'-'..rid)
  redis.call('ZREMRANGEBYSCORE', KEYS[2], '-inf', now-windowMs)
  redis.call('PEXPIRE', KEYS[2], windowMs)
  local failures=redis.call('ZCARD', KEYS[2])
  if failures >= threshold then
    redis.call('SET', KEYS[3], tostring(now+openMs), 'PX', openMs)
    redis.call('DEL', KEYS[2])
  end
elseif outcome == 'success' then
  redis.call('ZREMRANGEBYSCORE', KEYS[2], '-inf', now-windowMs)
  local first=redis.call('ZRANGE', KEYS[2], 0, 0)
  if first and first[1] then redis.call('ZREM', KEYS[2], first[1]) end
end
return 1
`;

  async reserve(args: {
    clientKey: string;
    nowMs: number;
    config: BudgetGuardConfig;
    estimatedTokens: number;
  }) {
    const { clientKey, nowMs, config } = args;
    const keys = [
      `${this.prefix}:rl:ipm:${clientKey}`,
      `${this.prefix}:rl:ipd:${clientKey}`,
      `${this.prefix}:rl:gd`,
      `${this.prefix}:budget:day`,
      `${this.prefix}:budget:ipd:${clientKey}`,
      `${this.prefix}:conc`,
      `${this.prefix}:circuit:open_until`,
    ];
    const rid = Math.random().toString(16).slice(2);
    const result = (await this.cmd([
      "EVAL",
      this.reserveScript,
      keys.length,
      ...keys,
      String(nowMs),
      clientKey,
      String(config.perIpMinute),
      String(config.perIpDay),
      String(config.globalDay),
      String(config.maxConcurrent),
      String(config.concurrencyLeaseSeconds * 1000),
      config.enabled ? "1" : "0",
      rid,
      String(config.dailyTokenBudget),
      String(Math.max(0, Math.floor(args.estimatedTokens || config.estimatedTokensPerRequest))),
    ])) as unknown[];
    const [allowed, reason, retryAfterSeconds, remaining, limit, reservationId] = result;
    return {
      allowed: Number(allowed) === 1,
      reason: allowed ? undefined : (reason as BudgetReason),
      retryAfterSeconds: Number(retryAfterSeconds) || undefined,
      remaining: Number(remaining),
      limit: Number(limit),
      reservationId: String(reservationId || ""),
    };
  }

  async release(args: {
    reservationId: string;
    outcome: "success" | "error" | "timeout" | "rate_limit";
    nowMs: number;
    config: BudgetGuardConfig;
  }) {
    if (!args.reservationId) return;
    const keys = [`${this.prefix}:conc`, `${this.prefix}:circuit:failures`, `${this.prefix}:circuit:open_until`];
    await this.cmd([
      "EVAL",
      this.releaseScript,
      keys.length,
      ...keys,
      String(args.nowMs),
      args.reservationId,
      args.outcome,
      String(args.config.circuitWindowSeconds * 1000),
      String(args.config.circuitFailureThreshold),
      String(args.config.circuitOpenSeconds * 1000),
    ]);
  }
}

class FailClosedStore implements Store {
  async reserve(): Promise<BudgetDecision & { reservationId?: string }> {
    return { allowed: false, reason: "backend_unavailable", retryAfterSeconds: 30 };
  }
  async release(): Promise<void> {
    /* no-op */
  }
}

function normalizeUrl(raw: string | undefined): string | undefined {
  const v = raw?.trim().replace(/^['"]|['"]$/g, "");
  if (!v) return undefined;
  if (/^https?:\/\//i.test(v)) return v;
  // Allow bare Upstash host in env; normalize to https.
  if (/^[a-z0-9.-]+\.upstash\.io\/?$/i.test(v)) return `https://${v.replace(/\/$/, "")}`;
  return v;
}

export function createBudgetGuard(env: Env = process.env): BudgetGuard {
  const config = loadBudgetGuardConfig(env);
  const url = normalizeUrl(env.UPSTASH_REDIS_REST_URL);
  const token = env.UPSTASH_REDIS_REST_TOKEN?.trim().replace(/^['"]|['"]$/g, "");
  const requestedBackend = (env.RATE_LIMIT_BACKEND || "").trim().toLowerCase();

  let store: Store;
  if (requestedBackend === "memory") {
    store = new MemoryStore();
  } else if (url && token) {
    const prefix = (env.BUDGET_KEY_PREFIX || "mb").trim().replace(/[^a-zA-Z0-9:_-]/g, "") || "mb";
    store = new UpstashStore(url, token, prefix);
  } else if (env.NODE_ENV === "production") {
    // Fail closed in production when distributed backend is not configured.
    store = new FailClosedStore();
  } else {
    store = new MemoryStore();
  }

  return {
    async checkAndReserve(input) {
      const nowMs = input.now ?? Date.now();
      const estimatedTokens = Math.max(
        0,
        Math.floor(input.estimatedTokens ?? config.estimatedTokensPerRequest),
      );
      try {
        if (config.configInvalidReason && config.enabled) {
          return { allowed: false, reason: "invalid_config", retryAfterSeconds: 30 };
        }
        const result = await store.reserve({
          clientKey: input.clientKey,
          nowMs,
          config,
          estimatedTokens,
        });
        if (!result.allowed || !result.reservationId) {
          return {
            allowed: false,
            reason: result.reason,
            retryAfterSeconds: result.retryAfterSeconds,
            limit: result.limit,
            remaining: result.remaining,
          };
        }
        let released = false;
        return {
          allowed: true,
          limit: result.limit,
          remaining: result.remaining,
          reservation: {
            async release(outcome, releaseNow?: number) {
              if (released) return;
              released = true;
              try {
                await store.release({
                  clientKey: input.clientKey,
                  reservationId: result.reservationId!,
                  outcome,
                  nowMs: releaseNow ?? Date.now(),
                  config,
                });
              } catch {
                // fail safe: lease TTL will expire
              }
            },
          },
        };
      } catch {
        // Redis unavailable / store error => fail closed in production, fail closed for upstash mode
        if (env.NODE_ENV === "production" || requestedBackend === "upstash" || (url && token)) {
          return { allowed: false, reason: "backend_unavailable", retryAfterSeconds: 30 };
        }
        return { allowed: false, reason: "backend_unavailable", retryAfterSeconds: 30 };
      }
    },
  };
}
