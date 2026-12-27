import { randomUUID } from "node:crypto";

import type { MeetingAnalysis } from "@/lib/shared/schemas";

import type { LLMProvider } from "../llm/provider";
import { parseRawAnalysisOutput } from "./parse-analysis";
import {
  buildMeetingAnalysisUserPrompt,
  MEETING_ANALYSIS_JSON_SCHEMA,
  MEETING_ANALYSIS_SCHEMA_NAME,
  MEETING_ANALYSIS_SYSTEM_PROMPT,
} from "./prompt";
import { validateAnalysisEvidence } from "./validate-evidence";

export interface AnalyzeMeetingInput {
  /** Уже проверенный и обрезанный по краям текст. */
  transcript: string;
  provider: LLMProvider;
  signal?: AbortSignal;
}

/**
 * Use case анализа встречи: оркестрирует вызов LLM, разбор, проверку
 * evidence, нормализацию и выдачу DTO с серверными идентификаторами.
 * Автоматических повторных вызовов LLM нет — только ручной retry пользователя.
 */
export async function analyzeMeeting({
  transcript,
  provider,
  signal,
}: AnalyzeMeetingInput): Promise<MeetingAnalysis> {
  const content = await provider.generateStructured(
    {
      schemaName: MEETING_ANALYSIS_SCHEMA_NAME,
      jsonSchema: MEETING_ANALYSIS_JSON_SCHEMA,
      systemPrompt: MEETING_ANALYSIS_SYSTEM_PROMPT,
      userPrompt: buildMeetingAnalysisUserPrompt(transcript),
      strict: true,
    },
    { signal },
  );

  const rawAnalysis = parseRawAnalysisOutput(content);
  const validated = validateAnalysisEvidence(rawAnalysis, transcript);

  return {
    summary: validated.summary,
    tasks: validated.tasks.map((task) => ({
      id: randomUUID(),
      title: task.title,
      assignee: task.assignee,
      deadline: task.deadline,
      evidence: task.evidence,
    })),
  };
}
