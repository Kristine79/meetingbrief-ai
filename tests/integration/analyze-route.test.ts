/* eslint-disable @typescript-eslint/no-explicit-any -- test file uses dynamic JSON payloads */
import { afterEach, describe, expect, it, vi } from "vitest";

import { handleAnalyzeRequest } from "@/lib/server/http/analyze-handler";
import { InMemoryRateLimiter } from "@/lib/server/http/rate-limit";
import { LLMError } from "@/lib/server/llm/errors";
import type { LLMProvider } from "@/lib/server/llm/provider";
import { MAX_REQUEST_BYTES } from "@/lib/shared/constants";

const CONTROL_TRANSCRIPT =
  "Договорились выпустить первую версию в пятницу.\nАня подготовит макет, Борис проверит форму.";

const VALID_ENV: Record<string, string> = {
  NODE_ENV: "test",
  LLM_PROVIDER: "groq",
  LLM_MODEL: "openai/gpt-oss-120b",
  LLM_BASE_URL: "https://api.groq.com/openai/v1",
  LLM_API_KEY: "test-secret-key",
  RATE_LIMIT_MAX_REQUESTS: "10",
  RATE_LIMIT_WINDOW_MS: "60000",
};

function makeRequest(
  body: unknown,
  init: { method?: string; headers?: Record<string, string>; url?: string; rawBody?: string } = {},
): Request {
  const headers: Record<string, string> = {
    "content-type": "application/json",
    origin: "http://localhost:3000",
    ...(init.headers ?? {}),
  };
  const payload = init.rawBody ?? (typeof body === "string" ? body : JSON.stringify(body));
  return new Request(init.url ?? "http://localhost:3000/api/analyze", {
    method: init.method ?? "POST",
    headers,
    body: init.method === "GET" || init.method === "HEAD" ? undefined : payload,
  });
}

function fakeProvider(content: string | (() => Promise<string> | string)): LLMProvider {
  return {
    id: "fake",
    model: "fake-model",
    generateStructured: vi.fn(async () =>
      typeof content === "function" ? await content() : content,
    ),
  };
}

function controlOutput() {
  return JSON.stringify({
    summary: "Команда договорилась выпустить первую версию в пятницу.",
    tasks: [
      {
        title: "Подготовить макет",
        assignee: "Аня",
        assigneeEvidence: "Аня подготовит макет",
        deadline: null,
        deadlineEvidence: null,
        evidence: "Аня подготовит макет",
      },
      {
        title: "Проверить форму",
        assignee: "Борис",
        assigneeEvidence: "Борис проверит форму",
        deadline: null,
        deadlineEvidence: null,
        evidence: "Борис проверит форму",
      },
    ],
  });
}

async function readJson<T>(response: Response): Promise<T> {
  return (await response.json()) as T;
}

function deps(overrides: Partial<Parameters<typeof handleAnalyzeRequest>[1]> = {}) {
  return {
    env: VALID_ENV,
    rateLimiter: new InMemoryRateLimiter({ maxRequests: 100, windowMs: 60_000 }),
    ...overrides,
  } satisfies Parameters<typeof handleAnalyzeRequest>[1];
}

describe("POST /api/analyze", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("возвращает 200 и DTO для контрольного примера; пятница не попадает в сроки задач", async () => {
    const provider = fakeProvider(controlOutput());
    const response = await handleAnalyzeRequest(
      makeRequest({ transcript: CONTROL_TRANSCRIPT }),
      deps({ getProvider: () => provider }),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("x-request-id")).toBeTruthy();
    const body = await readJson<any>(response);
    expect(body.summary).toContain("пятницу");
    expect(body.tasks).toHaveLength(2);
    expect(body.tasks[0]).toMatchObject({
      title: "Подготовить макет",
      assignee: "Аня",
      deadline: null,
      evidence: "Аня подготовит макет",
    });
    expect(body.tasks[1]).toMatchObject({
      title: "Проверить форму",
      assignee: "Борис",
      deadline: null,
      evidence: "Борис проверит форму",
    });
    expect(body.tasks[0].id).toMatch(/[0-9a-f-]{36}/i);
    expect(body.tasks[1].id).not.toBe(body.tasks[0].id);
    expect(Object.keys(body.tasks[0]).sort()).toEqual([
      "assignee",
      "deadline",
      "evidence",
      "id",
      "title",
    ]);
    expect(provider.generateStructured).toHaveBeenCalledTimes(1);
  });

  it("возвращает пустой список задач без ошибки", async () => {
    const provider = fakeProvider(
      JSON.stringify({ summary: "Итог встречи без поручений.", tasks: [] }),
    );
    const response = await handleAnalyzeRequest(
      makeRequest({ transcript: "Обсудили новости, ничего не решили." }),
      deps({ getProvider: () => provider }),
    );
    expect(response.status).toBe(200);
    const body = await readJson<any>(response);
    expect(body.tasks).toEqual([]);
    expect(body.summary).toContain("без поручений");
  });

  it.each([
    ["пустая строка", { transcript: "" }, 400, "INVALID_INPUT"],
    ["пробелы", { transcript: "   \n\t  " }, 400, "INVALID_INPUT"],
    ["transcript не строка", { transcript: 123 }, 400, "INVALID_INPUT"],
    ["нет transcript", { text: "привет" }, 400, "INVALID_INPUT"],
    ["лишнее поле", { transcript: "ok", mode: "fast" }, 400, "INVALID_INPUT"],
  ])("отклоняет некорректный запрос: %s", async (_name, body, status, code) => {
    const provider = fakeProvider(controlOutput());
    const response = await handleAnalyzeRequest(
      makeRequest(body),
      deps({ getProvider: () => provider }),
    );
    expect(response.status).toBe(status);
    const payload = await readJson<any>(response);
    expect(payload.error.code).toBe(code);
    expect(payload.requestId).toBeTruthy();
    expect(provider.generateStructured).not.toHaveBeenCalled();
  });

  it("возвращает 400 для невалидного JSON", async () => {
    const response = await handleAnalyzeRequest(
      makeRequest(null, { rawBody: "{ not json" }),
      deps({ getProvider: () => fakeProvider(controlOutput()) }),
    );
    expect(response.status).toBe(400);
    expect((await readJson<any>(response)).error.code).toBe("INVALID_INPUT");
  });

  it("возвращает 415 для неподдерживаемого Content-Type", async () => {
    const response = await handleAnalyzeRequest(
      makeRequest({ transcript: "ok" }, { headers: { "content-type": "text/plain" } }),
      deps({ getProvider: () => fakeProvider(controlOutput()) }),
    );
    expect(response.status).toBe(415);
    expect((await readJson<any>(response)).error.code).toBe("UNSUPPORTED_MEDIA_TYPE");
  });

  it("возвращает 413 для слишком большого тела запроса", async () => {
    const response = await handleAnalyzeRequest(
      makeRequest({ transcript: "a".repeat(MAX_REQUEST_BYTES + 100) }),
      deps({ getProvider: () => fakeProvider(controlOutput()) }),
    );
    expect(response.status).toBe(413);
    expect((await readJson<any>(response)).error.code).toBe("INPUT_TOO_LARGE");
  });

  it("возвращает 413 для слишком длинной расшифровки внутри лимита тела", async () => {
    const provider = fakeProvider(controlOutput());
    const response = await handleAnalyzeRequest(
      makeRequest({ transcript: "а".repeat(12_001) }),
      deps({ getProvider: () => provider }),
    );
    expect(response.status).toBe(413);
    const body = await readJson<any>(response);
    expect(body.error.code).toBe("INPUT_TOO_LARGE");
    expect(body.requestId).toBeTruthy();
    expect(provider.generateStructured).not.toHaveBeenCalled();
  });

  it("возвращает 405 METHOD_NOT_ALLOWED для GET с безопасным JSON envelope", async () => {
    const provider = fakeProvider(controlOutput());
    const response = await handleAnalyzeRequest(
      makeRequest(null, { method: "GET" }),
      deps({ getProvider: () => provider }),
    );
    expect(response.status).toBe(405);
    expect(response.headers.get("allow")).toBe("POST");
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("x-request-id")).toBeTruthy();
    const body = await readJson<any>(response);
    expect(body.error.code).toBe("METHOD_NOT_ALLOWED");
    expect(body.requestId).toBe(response.headers.get("x-request-id"));
    expect(provider.generateStructured).not.toHaveBeenCalled();
  });

  it.each(["PUT", "PATCH", "DELETE", "OPTIONS"])(
    "возвращает 405 METHOD_NOT_ALLOWED для %s",
    async (method) => {
      const provider = fakeProvider(controlOutput());
      const response = await handleAnalyzeRequest(
        makeRequest({ transcript: CONTROL_TRANSCRIPT }, { method }),
        deps({ getProvider: () => provider }),
      );
      expect(response.status).toBe(405);
      expect(response.headers.get("allow")).toBe("POST");
      expect(response.headers.get("cache-control")).toBe("no-store");
      const body = await readJson<any>(response);
      expect(body.error.code).toBe("METHOD_NOT_ALLOWED");
      expect(body.requestId).toBeTruthy();
      expect(provider.generateStructured).not.toHaveBeenCalled();
    },
  );

  it("отклоняет запрос с чужим Origin", async () => {
    const response = await handleAnalyzeRequest(
      makeRequest(
        { transcript: CONTROL_TRANSCRIPT },
        { headers: { origin: "https://evil.example" } },
      ),
      deps({ getProvider: () => fakeProvider(controlOutput()) }),
    );
    expect(response.status).toBe(403);
    expect((await readJson<any>(response)).error.code).toBe("FORBIDDEN_ORIGIN");
  });

  it("возвращает 429 при превышении rate limit (и не вызывает LLM)", async () => {
    const limiter = new InMemoryRateLimiter({ maxRequests: 1, windowMs: 60_000 });
    const provider = fakeProvider(controlOutput());
    const localDeps = deps({ getProvider: () => provider, rateLimiter: limiter });
    const first = await handleAnalyzeRequest(
      makeRequest({ transcript: CONTROL_TRANSCRIPT }),
      localDeps,
    );
    const second = await handleAnalyzeRequest(
      makeRequest({ transcript: CONTROL_TRANSCRIPT }),
      localDeps,
    );
    expect(first.status).toBe(200);
    expect(second.status).toBe(429);
    expect(second.headers.get("retry-after")).toBeTruthy();
    expect(second.headers.get("cache-control")).toBe("no-store");
    const body = await readJson<any>(second);
    expect(body.error.code).toBe("RATE_LIMITED");
    expect(body.requestId).toBeTruthy();
    expect(provider.generateStructured).toHaveBeenCalledTimes(1);
  });

  it("возвращает 502, если LLM вернул невалидный JSON", async () => {
    const response = await handleAnalyzeRequest(
      makeRequest({ transcript: CONTROL_TRANSCRIPT }),
      deps({ getProvider: () => fakeProvider("не json") }),
    );
    expect(response.status).toBe(502);
    expect((await readJson<any>(response)).error.code).toBe("INVALID_AI_RESPONSE");
  });

  it("возвращает 502, если LLM вернул JSON не по схеме", async () => {
    const response = await handleAnalyzeRequest(
      makeRequest({ transcript: CONTROL_TRANSCRIPT }),
      deps({ getProvider: () => fakeProvider(JSON.stringify({ summary: "ok" })) }),
    );
    expect(response.status).toBe(502);
    expect((await readJson<any>(response)).error.code).toBe("INVALID_AI_RESPONSE");
  });

  it("возвращает 502, если evidence задачи не найден в расшифровке", async () => {
    const bad = JSON.parse(controlOutput()) as any;
    bad.tasks[0].evidence = "Этого в тексте не было";
    const response = await handleAnalyzeRequest(
      makeRequest({ transcript: CONTROL_TRANSCRIPT }),
      deps({ getProvider: () => fakeProvider(JSON.stringify(bad)) }),
    );
    expect(response.status).toBe(502);
    expect((await readJson<any>(response)).error.code).toBe("INVALID_AI_RESPONSE");
  });

  it("возвращает 503 при ошибке конфигурации/недоступности провайдера", async () => {
    const response = await handleAnalyzeRequest(
      makeRequest({ transcript: CONTROL_TRANSCRIPT }),
      deps({
        getProvider: () => ({
          id: "fake",
          model: "fake",
          generateStructured: async () => {
            throw new LLMError("unavailable", { providerStatus: 503 });
          },
        }),
      }),
    );
    expect(response.status).toBe(503);
    expect((await readJson<any>(response)).error.code).toBe("PROVIDER_UNAVAILABLE");
  });

  it("возвращает 429 при rate limit от провайдера", async () => {
    const response = await handleAnalyzeRequest(
      makeRequest({ transcript: CONTROL_TRANSCRIPT }),
      deps({
        getProvider: () => ({
          id: "fake",
          model: "fake",
          generateStructured: async () => {
            throw new LLMError("rate_limit", { providerStatus: 429 });
          },
        }),
      }),
    );
    expect(response.status).toBe(429);
    expect((await readJson<any>(response)).error.code).toBe("RATE_LIMITED");
  });

  it("возвращает 504 при таймауте провайдера", async () => {
    const response = await handleAnalyzeRequest(
      makeRequest({ transcript: CONTROL_TRANSCRIPT }),
      deps({
        getProvider: () => ({
          id: "fake",
          model: "fake",
          generateStructured: async () => {
            throw new LLMError("timeout");
          },
        }),
      }),
    );
    expect(response.status).toBe(504);
    expect((await readJson<any>(response)).error.code).toBe("PROVIDER_TIMEOUT");
  });

  it("не раскрывает секреты и стек в ответе при неожиданной ошибке", async () => {
    const response = await handleAnalyzeRequest(
      makeRequest({ transcript: CONTROL_TRANSCRIPT }),
      deps({
        getProvider: () => ({
          id: "fake",
          model: "fake",
          generateStructured: async () => {
            throw new Error("boom sk-test-secret /etc/secret");
          },
        }),
      }),
    );
    expect(response.status).toBe(500);
    const text = await response.text();
    expect(text).not.toContain("sk-test-secret");
    expect(text).not.toContain("/etc/secret");
    expect(text).not.toContain("boom");
    const body = JSON.parse(text) as any;
    expect(body.error.code).toBe("INTERNAL_ERROR");
    expect(body.requestId).toBeTruthy();
  });

  it("логирует только безопасные метаданные", async () => {
    const log = vi.fn();
    const response = await handleAnalyzeRequest(
      makeRequest({ transcript: CONTROL_TRANSCRIPT }),
      deps({
        getProvider: () => fakeProvider(controlOutput()),
        log,
        createRequestId: () => "req-test-1",
        now: (() => {
          let t = 1000;
          return () => {
            t += 10;
            return t;
          };
        })(),
      }),
    );
    expect(response.status).toBe(200);
    expect(log).toHaveBeenCalledTimes(1);
    const entry = log.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(entry).toMatchObject({
      requestId: "req-test-1",
      status: 200,
      errorCode: null,
      provider: "fake",
      model: "fake-model",
    });
    expect(typeof entry.durationMs).toBe("number");
    expect(JSON.stringify(entry)).not.toContain(CONTROL_TRANSCRIPT);
    expect(JSON.stringify(entry)).not.toContain("secret");
  });

  it("логирует код ошибки при неуспешном запросе", async () => {
    const log = vi.fn();
    await handleAnalyzeRequest(
      makeRequest({ transcript: "" }),
      deps({
        getProvider: () => fakeProvider(controlOutput()),
        log,
        createRequestId: () => "req-err-1",
      }),
    );
    expect(log).toHaveBeenCalledTimes(1);
    expect(log.mock.calls[0]?.[0]).toMatchObject({
      requestId: "req-err-1",
      status: 400,
      errorCode: "INVALID_INPUT",
      provider: null,
      model: null,
    });
  });

  it('B3: doubles reserved token estimate when fallback provider is configured', async () => {
    let captured: number | undefined;
    const budgetGuard = {
      checkAndReserve: async (input: { estimatedTokens?: number }) => {
        captured = input.estimatedTokens;
        return {
          allowed: true,
          reservation: { release: async () => {} },
        };
      },
    };

    const response = await handleAnalyzeRequest(
      makeRequest({ transcript: CONTROL_TRANSCRIPT }),
      deps({
        getProvider: () => fakeProvider(controlOutput()),
        budgetGuard: budgetGuard as unknown as NonNullable<Parameters<typeof handleAnalyzeRequest>[1]>["budgetGuard"],
        env: {
          ...VALID_ENV,
          LLM_FALLBACK_PROVIDER: 'dahl',
          AI_ESTIMATED_TOKENS_PER_REQUEST: '1000',
          AI_RESERVED_OUTPUT_TOKENS: '1000',
          AI_PROMPT_OVERHEAD_TOKENS: '1000',
        },
      }),
    );

    expect(response.status).toBe(200);
    expect(captured).toBeDefined();
    // base estimate (floor/reserve/overhead + transcript) is doubled when fallback is configured
    expect(captured as number).toBeGreaterThanOrEqual(4000);
  });

  it('B2/B3: blocks LLM call when budget guard reports invalid_config', async () => {
    const provider = fakeProvider(controlOutput());
    const budgetGuard = {
      checkAndReserve: async () => ({
        allowed: false,
        reason: 'invalid_config' as const,
        retryAfterSeconds: 30,
      }),
    };

    const response = await handleAnalyzeRequest(
      makeRequest({ transcript: CONTROL_TRANSCRIPT }),
      deps({
        getProvider: () => provider,
        budgetGuard: budgetGuard as unknown as NonNullable<Parameters<typeof handleAnalyzeRequest>[1]>["budgetGuard"],
      }),
    );

    expect(response.status).toBe(503);
    const body = await readJson<any>(response);
    expect(body.error.code).toBe('PROVIDER_UNAVAILABLE');
    expect(provider.generateStructured).not.toHaveBeenCalled();
  });
});
