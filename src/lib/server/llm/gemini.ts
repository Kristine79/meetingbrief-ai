import { z } from "zod";

import { LLMError } from "./errors";
import type { LLMConfig } from "./config";
import type { GenerateOptions, LLMProvider, StructuredGenerationInput } from "./provider";

/**
 * Gemini native responseSchema использует OpenAPI-подобный подмножество схем.
 * Убираем поля, которые Gemini отклоняет (additionalProperties) и
 * преобразуем anyOf string|null в nullable string.
 */
function toGeminiSchema(schema: unknown): unknown {
  if (Array.isArray(schema)) return schema.map(toGeminiSchema);
  if (!schema || typeof schema !== "object") return schema;
  const obj = schema as Record<string, unknown>;

  // anyOf: [{type:"string"}, {type:"null"}] -> {type:"string", nullable:true}
  if (Array.isArray(obj.anyOf)) {
    const variants = obj.anyOf as Array<Record<string, unknown>>;
    const nonNull = variants.filter((v) => v && v.type !== "null");
    const hasNull = variants.some((v) => v && v.type === "null");
    if (hasNull && nonNull.length === 1) {
      const base = toGeminiSchema(nonNull[0]) as Record<string, unknown>;
      return { ...base, nullable: true };
    }
    return { ...obj, anyOf: variants.map(toGeminiSchema) };
  }

  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (k === "additionalProperties") continue; // Gemini rejects this field
    out[k] = toGeminiSchema(v);
  }
  return out;
}

const MAX_PROVIDER_RESPONSE_BYTES = 512 * 1024;

const providerResponseSchema = z.object({
  candidates: z
    .array(
      z.object({
        content: z
          .object({
            parts: z.array(z.object({ text: z.string().optional() })).optional(),
          })
          .optional(),
        finishReason: z.string().optional(),
      }),
    )
    .optional(),
  promptFeedback: z.object({ blockReason: z.string().optional() }).optional(),
  error: z
    .object({
      code: z.number().optional(),
      message: z.string().optional(),
      status: z.string().optional(),
    })
    .optional(),
});

function mapProviderHttpStatus(status: number): LLMError {
  if (status === 408 || status === 504) return new LLMError("timeout", { providerStatus: status });
  if (status === 429) return new LLMError("rate_limit", { providerStatus: status });
  if (status === 413) return new LLMError("input_too_large", { providerStatus: status });
  if (status === 422) return new LLMError("invalid_response", { providerStatus: status });
  return new LLMError("unavailable", { providerStatus: status });
}

async function readResponseTextWithLimit(response: Response, maxBytes: number): Promise<string> {
  if (!response.body) throw new LLMError("invalid_response");
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel().catch(() => undefined);
        throw new LLMError("invalid_response");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const combined = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(combined);
  } catch {
    throw new LLMError("invalid_response");
  }
}

export interface GeminiProviderDependencies {
  fetchImpl?: typeof fetch;
}

/**
 * Server-only Gemini adapter (native generateContent API).
 * Используется как временный сменный provider для MVP; контракт приложения не меняется.
 */
export function createGeminiProvider(
  config: LLMConfig,
  dependencies: GeminiProviderDependencies = {},
): LLMProvider {
  const fetchImpl = dependencies.fetchImpl ?? fetch;

  return {
    id: config.provider,
    model: config.model,

    async generateStructured(
      input: StructuredGenerationInput,
      options: GenerateOptions = {},
    ): Promise<string> {
      const controller = new AbortController();
      let timedOut = false;
      const externalSignal = options.signal;
      const onExternalAbort = () => controller.abort();
      if (externalSignal) {
        if (externalSignal.aborted) controller.abort();
        else externalSignal.addEventListener("abort", onExternalAbort, { once: true });
      }
      const timer = setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, config.timeoutMs);

      // Gemini native generateContent. Structured output via responseMimeType + responseSchema.
      const requestBody = {
        systemInstruction: {
          parts: [{ text: input.systemPrompt }],
        },
        contents: [
          {
            role: "user",
            parts: [{ text: input.userPrompt }],
          },
        ],
        generationConfig: {
          temperature: 0,
          maxOutputTokens: config.maxOutputTokens,
          responseMimeType: "application/json",
          responseSchema: toGeminiSchema(input.jsonSchema),
        },
      };

      try {
        const url = `${config.baseUrl}/models/${encodeURIComponent(config.model)}:generateContent`;
        let response: Response;
        try {
          response = await fetchImpl(url, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "x-goog-api-key": config.apiKey,
              Accept: "application/json",
            },
            body: JSON.stringify(requestBody),
            signal: controller.signal,
            redirect: "error",
            cache: "no-store",
          });
        } catch (error) {
          if (timedOut) throw new LLMError("timeout", { cause: error });
          if (externalSignal?.aborted) throw new LLMError("unavailable", { cause: error });
          throw new LLMError("unavailable", { cause: error });
        }

        if (!response.ok) {
          await response.body?.cancel().catch(() => undefined);
          throw mapProviderHttpStatus(response.status);
        }

        let rawText: string;
        try {
          rawText = await readResponseTextWithLimit(response, MAX_PROVIDER_RESPONSE_BYTES);
        } catch (error) {
          if (error instanceof LLMError) throw error;
          if (timedOut) throw new LLMError("timeout", { cause: error });
          if (externalSignal?.aborted) throw new LLMError("unavailable", { cause: error });
          throw new LLMError("invalid_response", { cause: error });
        }

        let parsedJson: unknown;
        try {
          parsedJson = JSON.parse(rawText);
        } catch {
          throw new LLMError("invalid_response");
        }

        const parsed = providerResponseSchema.safeParse(parsedJson);
        if (!parsed.success) throw new LLMError("invalid_response");

        if (parsed.data.error) {
          throw new LLMError("unavailable");
        }

        const candidate = parsed.data.candidates?.[0];
        if (!candidate) throw new LLMError("invalid_response");
        if (candidate.finishReason === "MAX_TOKENS") throw new LLMError("invalid_response");

        const text = (candidate.content?.parts ?? [])
          .map((part) => (typeof part.text === "string" ? part.text : ""))
          .join("")
          .trim();

        if (!text) throw new LLMError("invalid_response");
        return text;
      } finally {
        clearTimeout(timer);
        externalSignal?.removeEventListener("abort", onExternalAbort);
      }
    },
  };
}
