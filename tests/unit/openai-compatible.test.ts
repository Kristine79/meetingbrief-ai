import { describe, expect, it, vi } from "vitest";

import type { LLMConfig } from "@/lib/server/llm/config";
import { LLMError } from "@/lib/server/llm/errors";
import { createOpenAICompatibleProvider } from "@/lib/server/llm/openai-compatible";
import type { StructuredGenerationInput } from "@/lib/server/llm/provider";

const CONFIG: LLMConfig = {
  provider: "groq",
  model: "openai/gpt-oss-120b",
  baseUrl: "https://api.groq.com/openai/v1",
  apiKey: "secret-test-key",
  timeoutMs: 2_000,
  maxOutputTokens: 1_024,
  reasoningEffort: "low",
};

const INPUT: StructuredGenerationInput = {
  schemaName: "meeting_analysis",
  jsonSchema: { type: "object", additionalProperties: false, properties: {} },
  systemPrompt: "системный промпт",
  userPrompt: "пользовательский промпт",
  strict: true,
};

function completionResponse(content: string | null, finishReason = "stop") {
  return new Response(
    JSON.stringify({
      id: "chatcmpl-1",
      choices: [{ index: 0, message: { role: "assistant", content }, finish_reason: finishReason }],
    }),
    { status: 200, headers: { "content-type": "application/json" } },
  );
}

async function expectLLMError(
  promise: Promise<unknown>,
  kind: string,
  providerStatus?: number,
): Promise<LLMError> {
  try {
    await promise;
    throw new Error("Ожидалась ошибка LLMError");
  } catch (error) {
    expect(error).toBeInstanceOf(LLMError);
    const llmError = error as LLMError;
    expect(llmError.kind).toBe(kind);
    if (providerStatus !== undefined) expect(llmError.providerStatus).toBe(providerStatus);
    expect(llmError.message).not.toContain("secret-test-key");
    return llmError;
  }
}

describe("createOpenAICompatibleProvider — запрос", () => {
  it("отправляет strict JSON Schema запрос в allowlisted endpoint и возвращает content", async () => {
    const fetchMock = vi.fn<typeof fetch>(async () => completionResponse('{"ok":true}'));
    const provider = createOpenAICompatibleProvider(CONFIG, { fetchImpl: fetchMock });

    const content = await provider.generateStructured(INPUT);

    expect(content).toBe('{"ok":true}');
    expect(provider.id).toBe("groq");
    expect(provider.model).toBe("openai/gpt-oss-120b");
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe("https://api.groq.com/openai/v1/chat/completions");
    expect(init?.method).toBe("POST");
    expect(init?.redirect).toBe("error");
    expect(init?.cache).toBe("no-store");
    expect(init?.signal).toBeInstanceOf(AbortSignal);

    const headers = new Headers(init?.headers);
    expect(headers.get("authorization")).toBe("Bearer secret-test-key");
    expect(headers.get("content-type")).toBe("application/json");

    const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
    expect(body.model).toBe("openai/gpt-oss-120b");
    expect(body.max_completion_tokens).toBe(1_024);
    expect(body.reasoning_effort).toBe("low");
    expect(body.messages).toEqual([
      { role: "system", content: "системный промпт" },
      { role: "user", content: "пользовательский промпт" },
    ]);
    expect(body.response_format).toEqual({
      type: "json_schema",
      json_schema: {
        name: "meeting_analysis",
        strict: true,
        schema: INPUT.jsonSchema,
      },
    });
  });

  it("не отправляет reasoning_effort, если он не задан в конфигурации", async () => {
    const fetchMock = vi.fn<typeof fetch>(async () => completionResponse("{}"));
    const configWithoutEffort = { ...CONFIG };
    delete (configWithoutEffort as { reasoningEffort?: unknown }).reasoningEffort;
    const provider = createOpenAICompatibleProvider(configWithoutEffort, { fetchImpl: fetchMock });

    await provider.generateStructured(INPUT);

    const body = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body)) as Record<string, unknown>;
    expect("reasoning_effort" in body).toBe(false);
  });
});

describe("createOpenAICompatibleProvider — HTTP-ошибки", () => {
  it.each([
    [429, "rate_limit"],
    [503, "unavailable"],
    [500, "unavailable"],
    [401, "unavailable"],
    [403, "unavailable"],
    [404, "unavailable"],
    [400, "unavailable"],
    [408, "timeout"],
    [504, "timeout"],
    [413, "input_too_large"],
    [422, "invalid_response"],
  ] as const)("HTTP %i → LLMError(%s)", async (status, kind) => {
    const fetchMock = vi.fn<typeof fetch>(
      async () =>
        new Response(JSON.stringify({ error: { message: "provider details secret-test-key" } }), {
          status,
          headers: { "content-type": "application/json" },
        }),
    );
    const provider = createOpenAICompatibleProvider(CONFIG, { fetchImpl: fetchMock });
    const error = await expectLLMError(provider.generateStructured(INPUT), kind, status);
    expect(error.message).not.toContain("provider details");
  });
});

describe("createOpenAICompatibleProvider — некорректный ответ", () => {
  it.each([
    ["не JSON", new Response("<html>oops</html>", { status: 200 })],
    ["JSON без choices", new Response(JSON.stringify({ id: "x" }), { status: 200 })],
    ["пустой choices", new Response(JSON.stringify({ choices: [] }), { status: 200 })],
    [
      "content = null",
      new Response(JSON.stringify({ choices: [{ message: { content: null } }] }), { status: 200 }),
    ],
    [
      "пустой content",
      new Response(JSON.stringify({ choices: [{ message: { content: "   " } }] }), { status: 200 }),
    ],
    ["обрыв по лимиту токенов", completionResponse('{"summary":"обрыв', "length")],
  ])("отклоняет ответ: %s", async (_name, response) => {
    const fetchMock = vi.fn<typeof fetch>(async () => response);
    const provider = createOpenAICompatibleProvider(CONFIG, { fetchImpl: fetchMock });
    await expectLLMError(provider.generateStructured(INPUT), "invalid_response");
  });

  it("отклоняет слишком большой ответ провайдера", async () => {
    const huge = JSON.stringify({
      choices: [{ message: { content: "а".repeat(600 * 1024) } }],
    });
    const fetchMock = vi.fn<typeof fetch>(async () => new Response(huge, { status: 200 }));
    const provider = createOpenAICompatibleProvider(CONFIG, { fetchImpl: fetchMock });
    await expectLLMError(provider.generateStructured(INPUT), "invalid_response");
  });

  it("игнорирует reasoning-поля и берёт только content", async () => {
    const fetchMock = vi.fn<typeof fetch>(
      async () =>
        new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: '{"summary":"Итог","tasks":[]}',
                  reasoning: "секретные рассуждения модели",
                },
                finish_reason: "stop",
              },
            ],
          }),
          { status: 200 },
        ),
    );
    const provider = createOpenAICompatibleProvider(CONFIG, { fetchImpl: fetchMock });
    await expect(provider.generateStructured(INPUT)).resolves.toBe('{"summary":"Итог","tasks":[]}');
  });
});

describe("createOpenAICompatibleProvider — сеть и таймаут", () => {
  it("сетевую ошибку превращает в unavailable и не раскрывает её текст", async () => {
    const fetchMock = vi.fn<typeof fetch>(async () => {
      throw new TypeError("connect ECONNREFUSED secret-test-key");
    });
    const provider = createOpenAICompatibleProvider(CONFIG, { fetchImpl: fetchMock });
    const error = await expectLLMError(provider.generateStructured(INPUT), "unavailable");
    expect(error.message).not.toContain("ECONNREFUSED");
  });

  it("прерывает зависший запрос по таймауту и возвращает timeout", async () => {
    const fetchMock = vi.fn<typeof fetch>((_url, init) => {
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => {
          reject(new DOMException("The operation was aborted.", "AbortError"));
        });
      });
    });
    const provider = createOpenAICompatibleProvider(
      { ...CONFIG, timeoutMs: 20 },
      { fetchImpl: fetchMock },
    );

    const startedAt = Date.now();
    await expectLLMError(provider.generateStructured(INPUT), "timeout");
    expect(Date.now() - startedAt).toBeLessThan(1_000);
    expect(fetchMock.mock.calls[0]?.[1]?.signal?.aborted).toBe(true);
  });

  it("не начинает запрос, если внешний signal уже отменён", async () => {
    const fetchMock = vi.fn<typeof fetch>(async (_url, init) => {
      if (init?.signal?.aborted) {
        throw new DOMException("The operation was aborted.", "AbortError");
      }
      return completionResponse("{}");
    });
    const provider = createOpenAICompatibleProvider(CONFIG, { fetchImpl: fetchMock });
    const controller = new AbortController();
    controller.abort();

    try {
      await provider.generateStructured(INPUT, { signal: controller.signal });
      throw new Error("Ожидалась ошибка");
    } catch (error) {
      // Допустимы оба безопасных исхода: наша обёртка (LLMError unavailable)
      // или нативный AbortError от fetch/undici.
      const isSafeAbort =
        (error instanceof LLMError && error.kind === "unavailable") ||
        (error instanceof Error && /abort/i.test(error.name + error.message));
      expect(isSafeAbort).toBe(true);
    }
    // Если fetch был вызван, сигнал уже был отменён.
    expect(fetchMock.mock.calls.every(([, init]) => init?.signal?.aborted === true)).toBe(true);
  });
});
