export const APP_NAME = "MeetingBrief";
export const APP_TAGLINE = "AI-протокол встреч";

/** Лимит текста по умолчанию. Может быть переопределён env MAX_TRANSCRIPT_LENGTH. */
export const MAX_TRANSCRIPT_LENGTH = 12_000;
export const MAX_TRANSCRIPT_LENGTH_LIMIT = 30_000;
export const MIN_TRANSCRIPT_LENGTH = 1_000;

/** Ограничение на сырое тело HTTP-запроса (JSON + экранирование). */
export const MAX_REQUEST_BYTES = 256 * 1024;

export const MAX_SUMMARY_LENGTH = 1_500;
export const MAX_TASKS = 30;
export const MAX_TASK_TITLE_LENGTH = 200;
export const MAX_ASSIGNEE_LENGTH = 120;
export const MAX_DEADLINE_LENGTH = 120;
export const MAX_EVIDENCE_LENGTH = 600;

export const CLIENT_ANALYZE_TIMEOUT_MS = 45_000;

export const DEFAULT_LLM_TIMEOUT_MS = 30_000;
export const DEFAULT_LLM_MAX_OUTPUT_TOKENS = 4_096;
export const MIN_LLM_TIMEOUT_MS = 1_000;
export const MAX_LLM_TIMEOUT_MS = 120_000;
export const MIN_LLM_MAX_OUTPUT_TOKENS = 256;
export const MAX_LLM_MAX_OUTPUT_TOKENS = 16_384;

export const DEFAULT_RATE_LIMIT_MAX_REQUESTS = 10;
export const DEFAULT_RATE_LIMIT_WINDOW_MS = 60_000;
export const MIN_RATE_LIMIT_MAX_REQUESTS = 1;
export const MAX_RATE_LIMIT_MAX_REQUESTS = 1_000;
export const MIN_RATE_LIMIT_WINDOW_MS = 1_000;
export const MAX_RATE_LIMIT_WINDOW_MS = 3_600_000;
