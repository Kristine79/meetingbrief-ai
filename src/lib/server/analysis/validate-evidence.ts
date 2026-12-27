import type { RawMeetingAnalysis } from "@/lib/shared/schemas";
import {
  containsNameMention,
  containsNormalizedFragment,
  normalizeForMatch,
  normalizeWhitespace,
} from "@/lib/shared/text";

import { AnalysisValidationError } from "./errors";

export interface ValidatedMeetingTask {
  title: string;
  assignee: string | null;
  deadline: string | null;
  evidence: string;
}

export interface ValidatedMeetingAnalysis {
  summary: string;
  tasks: ValidatedMeetingTask[];
}

/**
 * Стратегия обработки неподтверждённых данных (задокументирована в docs/ARCHITECTURE.md):
 *
 * 1. Если не подтверждается сама задача (evidence не найден в расшифровке после
 *    осторожной нормализации), отклоняется весь ответ: 502 INVALID_AI_RESPONSE.
 *    Задачи никогда не удаляются молча.
 * 2. Если не подтверждается необязательное поле (assignee или deadline),
 *    только это поле заменяется на null. Так мы не показываем ложную
 *    ответственность или срок, но сохраняем подтверждённую задачу.
 *
 * Важно: подтверждение цитаты не доказывает, что модель верно поняла смысл.
 * Это снижение риска, а не гарантия отсутствия ошибок.
 */
export function validateAnalysisEvidence(
  rawAnalysis: RawMeetingAnalysis,
  transcript: string,
): ValidatedMeetingAnalysis {
  const normalizedTranscript = normalizeForMatch(transcript);

  const tasks = rawAnalysis.tasks.map((task) => {
    const evidence = normalizeWhitespace(task.evidence);
    const normalizedEvidence = normalizeForMatch(evidence);
    if (!normalizedEvidence || !normalizedTranscript.includes(normalizedEvidence)) {
      // Не раскрываем в ошибке текст цитаты или расшифровки.
      throw new AnalysisValidationError("evidence_not_found");
    }

    const summary = normalizeWhitespace(rawAnalysis.summary);
    if (!summary) throw new AnalysisValidationError("schema_mismatch");

    const title = normalizeWhitespace(task.title);
    if (!title) throw new AnalysisValidationError("schema_mismatch");

    let assignee: string | null = task.assignee ? normalizeWhitespace(task.assignee) : null;
    const assigneeEvidence = task.assigneeEvidence
      ? normalizeWhitespace(task.assigneeEvidence)
      : null;

    const assigneeIsConfirmed =
      assignee !== null &&
      assigneeEvidence !== null &&
      containsNormalizedFragment(transcript, assigneeEvidence) &&
      containsNameMention(assignee, assigneeEvidence);
    if (!assigneeIsConfirmed) assignee = null;

    let deadline: string | null = task.deadline ? normalizeWhitespace(task.deadline) : null;
    const deadlineEvidence = task.deadlineEvidence
      ? normalizeWhitespace(task.deadlineEvidence)
      : null;

    const normalizedDeadline = deadline ? normalizeForMatch(deadline) : "";
    const deadlineIsConfirmed =
      deadline !== null &&
      deadlineEvidence !== null &&
      containsNormalizedFragment(transcript, deadlineEvidence) &&
      normalizedDeadline.length > 0 &&
      normalizeForMatch(deadlineEvidence).includes(normalizedDeadline);
    if (!deadlineIsConfirmed) deadline = null;

    return { title, assignee, deadline, evidence };
  });

  return { summary: normalizeWhitespace(rawAnalysis.summary), tasks };
}
