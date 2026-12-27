import { z } from "zod";

import {
  MAX_ASSIGNEE_LENGTH,
  MAX_DEADLINE_LENGTH,
  MAX_EVIDENCE_LENGTH,
  MAX_SUMMARY_LENGTH,
  MAX_TASKS,
  MAX_TASK_TITLE_LENGTH,
} from "@/lib/shared/constants";

/** Схема запроса POST /api/analyze. */
export const analyzeRequestSchema = z.strictObject({
  transcript: z.string(),
});

export type AnalyzeRequest = z.infer<typeof analyzeRequestSchema>;

/**
 * Сырой ответ LLM. Это недоверенные данные: сначала JSON.parse,
 * затем эта Zod-схема, затем проверка evidence и нормализация.
 */
const trimmedNonEmptyString = (maxLength: number) => z.string().trim().min(1).max(maxLength);

export const rawMeetingTaskSchema = z.strictObject({
  title: trimmedNonEmptyString(MAX_TASK_TITLE_LENGTH),
  assignee: trimmedNonEmptyString(MAX_ASSIGNEE_LENGTH).nullable(),
  assigneeEvidence: trimmedNonEmptyString(MAX_EVIDENCE_LENGTH).nullable(),
  deadline: trimmedNonEmptyString(MAX_DEADLINE_LENGTH).nullable(),
  deadlineEvidence: trimmedNonEmptyString(MAX_EVIDENCE_LENGTH).nullable(),
  evidence: trimmedNonEmptyString(MAX_EVIDENCE_LENGTH),
});

export const rawMeetingAnalysisSchema = z.strictObject({
  summary: trimmedNonEmptyString(MAX_SUMMARY_LENGTH),
  tasks: z.array(rawMeetingTaskSchema).max(MAX_TASKS),
});

export type RawMeetingTask = z.infer<typeof rawMeetingTaskSchema>;
export type RawMeetingAnalysis = z.infer<typeof rawMeetingAnalysisSchema>;

/** Публичный контракт успешного ответа. */
export const meetingTaskSchema = z.strictObject({
  id: z.string().min(1),
  title: z.string().min(1),
  assignee: z.string().min(1).nullable(),
  deadline: z.string().min(1).nullable(),
  evidence: z.string().min(1),
});

export const meetingAnalysisSchema = z.strictObject({
  summary: z.string().min(1),
  tasks: z.array(meetingTaskSchema),
});

export type MeetingTask = z.infer<typeof meetingTaskSchema>;
export type MeetingAnalysis = z.infer<typeof meetingAnalysisSchema>;

/** Единый формат ошибок API. */
export const API_ERROR_CODES = [
  "INVALID_INPUT",
  "INPUT_TOO_LARGE",
  "UNSUPPORTED_MEDIA_TYPE",
  "FORBIDDEN_ORIGIN",
  "METHOD_NOT_ALLOWED",
  "RATE_LIMITED",
  "INVALID_AI_RESPONSE",
  "PROVIDER_UNAVAILABLE",
  "PROVIDER_TIMEOUT",
  "INTERNAL_ERROR",
] as const;

export const apiErrorCodeSchema = z.enum(API_ERROR_CODES);
export type ApiErrorCode = z.infer<typeof apiErrorCodeSchema>;

export const apiErrorResponseSchema = z.strictObject({
  error: z.strictObject({
    code: apiErrorCodeSchema,
    message: z.string().min(1),
  }),
  requestId: z.string().min(1),
});

export type ApiErrorResponse = z.infer<typeof apiErrorResponseSchema>;
