import { z } from "zod";

import { LLMError } from "./errors";
import type { LLMConfig } from "./config";
import type { GenerateOptions, LLMProvider, StructuredGenerationInput } from "./provider";

const MAX_PROVIDER_RESPONSE_BYTES = 512 * 1024;

const providerResponseSchema = z.object({
  choices: z
    .array(
      z.object({
        message: z.object({
          content: z.string().nullable().optional(),
        }),
        finish_reason: z.string().nullable().optional(),
      }),
    )
    .min(1),
});

function mapProviderHttpStatus(status: number): LLMError {
  if (status === 408 || status === 504) {
    return new LLMError("timeout", { providerStatus: status });
  }
  if (status === 429) {
    return new LLMError("rate_limit", { providerStatus: status });
  }
  if (status === 413) {
    return new LLMError("input_too_large", { providerStatus: status });
  }
  if (status === 422) {
    return new LLMError("invalid_response", { providerStatus: status });
  }
  // 400/401/403/404/5xx и остальные коды не раскрываем клиенту.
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

export interface OpenAICompatibleProviderDependencies {
  fetchImpl?: typeof fetch;
}

/**
 * Небольшой типизированный HTTP-клиент для OpenAI-compatible Chat Completions.
 * Использует JSON Schema в strict-режиме и не передаёт провайдеру инструменты,
 * браузер, файлы или код. Endpoint и модель приходят только из серверной конфигурации.
 */
export function createOpenAICompatibleProvider(
  config: LLMConfig,
  dependencies: OpenAICompatibleProviderDependencies = {},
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

      const requestBody = {
        model: config.model,
        messages: [
          { role: "system", content: input.systemPrompt },
          { role: "user", content: input.userPrompt },
        ],
        response_format: {
          type: "json_schema",
          json_schema: {
            name: input.schemaName,
            strict: input.strict ?? true,
            schema: input.jsonSchema,
          },
        },
        max_completion_tokens: config.maxOutputTokens,
        ...(config.reasoningEffort ? { reasoning_effort: config.reasoningEffort } : {}),
      };

      try {
        let response: Response;
        try {
          response = await fetchImpl(`${config.baseUrl}/chat/completions`, {
            method: "POST",
            headers: {
              Authorization: `Bearer ${config.apiKey}`,
              "Content-Type": "application/json",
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

        const parsedResponse = providerResponseSchema.safeParse(parsedJson);
        if (!parsedResponse.success) throw new LLMError("invalid_response");

        const choice = parsedResponse.data.choices[0];
        if (!choice) throw new LLMError("invalid_response");

        const content = choice.message.content;
        if (typeof content !== "string" || content.trim().length === 0) {
          throw new LLMError("invalid_response");
        }
        if (choice.finish_reason === "length") {
          throw new LLMError("invalid_response", { providerStatus: 200 });
        }

        return content;
      } finally {
        clearTimeout(timer);
        externalSignal?.removeEventListener("abort", onExternalAbort);
      }
    },
  };
}
