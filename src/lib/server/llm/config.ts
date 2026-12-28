import {
  DEFAULT_LLM_MAX_OUTPUT_TOKENS,
  DEFAULT_LLM_TIMEOUT_MS,
  MAX_LLM_MAX_OUTPUT_TOKENS,
  MAX_LLM_TIMEOUT_MS,
  MIN_LLM_MAX_OUTPUT_TOKENS,
  MIN_LLM_TIMEOUT_MS,
} from "@/lib/shared/constants";

import { LLMError } from "./errors";

export type EnvRecord = Readonly<Record<string, string | undefined>>;

interface ProviderDefinition {
  readonly id: string;
  readonly baseUrl: string;
  readonly defaultModel: string;
  readonly allowedModels: readonly string[];
  readonly reasoningEffort?: "low" | "medium" | "high";
}

/**
 * Единственный источник разрешённых provider endpoint'ов.
 * Клиентский запрос не может повлиять на URL или модель.
 *
 * Чтобы подключить DeepSeek / ModelScope / Alibaba Cloud / другой
 * OpenAI-compatible endpoint, добавьте сюда запись с точным baseUrl,
 * списком моделей и (при необходимости) reasoningEffort.
 */
export const LLM_PROVIDER_REGISTRY = {
  groq: {
    id: "groq",
    baseUrl: "https://api.groq.com/openai/v1",
    defaultModel: "openai/gpt-oss-120b",
    allowedModels: ["openai/gpt-oss-120b"],
    reasoningEffort: "low",
  },
  gemini: {
    id: "gemini",
    baseUrl: "https://generativelanguage.googleapis.com/v1beta",
    defaultModel: "gemini-3.1-flash-lite-preview",
    allowedModels: ["gemini-3.1-flash-lite-preview", "gemini-2.5-flash", "gemini-2.5-flash-lite", "gemini-2.0-flash"],
  },
  dahl: {
    id: "dahl",
    baseUrl: "https://inference.dahl.global/v1",
    defaultModel: "deepseek-ai/DeepSeek-V4-Flash-0731",
    allowedModels: ["deepseek-ai/DeepSeek-V4-Flash-0731"],
  },
  supertoken: {
    id: "supertoken",
    baseUrl: "https://std.ai.id/v1",
    defaultModel: "supertoken/DeepSeek-V4-Flash-0731",
    allowedModels: ["supertoken/DeepSeek-V4-Flash-0731"],
  },
} as const satisfies Record<string, ProviderDefinition>;

export type LLMProviderId = keyof typeof LLM_PROVIDER_REGISTRY;

const PROVIDER_API_KEY_ENV: Record<LLMProviderId, string> = {
  groq: "LLM_API_KEY",
  gemini: "LLM_API_KEY",
  dahl: "DAHL_API_KEY",
  supertoken: "SUPERTOKEN_API_KEY",
};

export interface LLMConfig {
  provider: LLMProviderId;
  model: string;
  baseUrl: string;
  apiKey: string;
  timeoutMs: number;
  maxOutputTokens: number;
  reasoningEffort?: "low" | "medium" | "high";
}

export interface LLMRuntimeConfig {
  primary: LLMConfig;
  fallback: LLMConfig | null;
}

function parseBoundedInteger(
  rawValue: string | undefined,
  fallback: number,
  min: number,
  max: number,
): number {
  if (rawValue === undefined || rawValue.trim() === "") return fallback;
  const trimmed = rawValue.trim();
  if (!/^\d+$/.test(trimmed)) throw new LLMError("configuration");
  const parsed = Number(trimmed);
  if (!Number.isSafeInteger(parsed) || parsed < min || parsed > max) {
    throw new LLMError("configuration");
  }
  return parsed;
}

function readProviderApiKey(providerId: LLMProviderId, env: EnvRecord): string {
  const specific = env[PROVIDER_API_KEY_ENV[providerId]]?.trim();
  if (specific) return specific;
  const generic = env.LLM_API_KEY?.trim();
  if (generic) return generic;
  throw new LLMError("configuration");
}

function parseProviderId(raw: string | undefined, fallback: LLMProviderId): LLMProviderId {
  const value = raw?.trim() || fallback;
  if (!Object.hasOwn(LLM_PROVIDER_REGISTRY, value)) {
    throw new LLMError("configuration");
  }
  return value as LLMProviderId;
}

function loadProviderConfig(
  env: EnvRecord,
  providerId: LLMProviderId,
  options: { useDefaultModel?: boolean; allowBaseUrlOverride?: boolean } = {},
): LLMConfig {
  const provider = LLM_PROVIDER_REGISTRY[providerId];
  const model = options.useDefaultModel
    ? provider.defaultModel
    : env.LLM_MODEL?.trim() || provider.defaultModel;
  const allowedModels: readonly string[] = provider.allowedModels;
  if (!allowedModels.includes(model)) {
    throw new LLMError("configuration");
  }

  const allowBaseUrlOverride = options.allowBaseUrlOverride ?? true;
  const requestedBaseUrl = allowBaseUrlOverride ? env.LLM_BASE_URL?.trim() : undefined;
  const baseUrl = requestedBaseUrl ? requestedBaseUrl.replace(/\/+$/, "") : provider.baseUrl;
  if (baseUrl !== provider.baseUrl) {
    throw new LLMError("configuration");
  }

  const apiKey = readProviderApiKey(providerId, env);

  const timeoutMs = parseBoundedInteger(
    env.LLM_TIMEOUT_MS,
    DEFAULT_LLM_TIMEOUT_MS,
    MIN_LLM_TIMEOUT_MS,
    MAX_LLM_TIMEOUT_MS,
  );
  const maxOutputTokens = parseBoundedInteger(
    env.LLM_MAX_OUTPUT_TOKENS,
    DEFAULT_LLM_MAX_OUTPUT_TOKENS,
    MIN_LLM_MAX_OUTPUT_TOKENS,
    MAX_LLM_MAX_OUTPUT_TOKENS,
  );

  return {
    provider: provider.id,
    model,
    baseUrl,
    apiKey,
    timeoutMs,
    maxOutputTokens,
    ...("reasoningEffort" in provider ? { reasoningEffort: provider.reasoningEffort } : {}),
  };
}

/**
 * Загружает и строго проверяет серверную конфигурацию LLM.
 * Ошибки не содержат значений переменных окружения.
 */
export function loadLLMConfig(env: EnvRecord = process.env): LLMConfig {
  return loadLLMRuntimeConfig(env).primary;
}

export function loadLLMRuntimeConfig(env: EnvRecord = process.env): LLMRuntimeConfig {
  const primaryId = parseProviderId(env.LLM_PROVIDER, "groq");
  const primary = loadProviderConfig(env, primaryId, { allowBaseUrlOverride: true });

  const fallbackRaw = env.LLM_FALLBACK_PROVIDER?.trim();
  if (!fallbackRaw) {
    return { primary, fallback: null };
  }

  const fallbackId = parseProviderId(fallbackRaw, primaryId);
  if (fallbackId === primaryId) {
    throw new LLMError("configuration");
  }
  // Fallback uses its own default model/baseUrl. LLM_MODEL/LLM_BASE_URL apply to primary only.
  const fallback = loadProviderConfig(env, fallbackId, {
    useDefaultModel: true,
    allowBaseUrlOverride: false,
  });

  return { primary, fallback };
}
