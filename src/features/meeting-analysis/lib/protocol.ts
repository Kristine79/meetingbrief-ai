import type { MeetingAnalysis, MeetingTask } from "@/lib/shared/schemas";
import { normalizeWhitespace } from "@/lib/shared/text";

/** Поля задачи, которые пользователь может уточнить вручную. */
export type TaskOverrideField = "assignee" | "deadline";

export type TaskOverride = Partial<Record<TaskOverrideField, string>>;

/** Ручные уточнения по id задачи. Ключ — id из результата конкретного анализа. */
export type TaskOverrides = Record<string, TaskOverride>;

/** Пометка для полей, изменённых пользователем: не должна выглядеть как ответ AI. */
export const MANUAL_MARKER = "уточнено вручную";
export const MANUAL_MARKER_LABEL = "Уточнено вручную";
export const MANUAL_MARKER_NOTE =
  "Пометка «уточнено вручную» означает, что поле изменено пользователем после AI-анализа; исходные значения AI сохранены.";
export const EMPTY_VALUE_LABEL = "Не указан";
export const EMPTY_VALUE_EXPORT = "не указан";

/**
 * В текущей схеме анализа нет отдельного списка решений (только summary и tasks).
 * Не придумываем решения: честно фиксируем это в соответствующих разделах документа.
 */
export const DECISIONS_SECTION_NOTE =
  "В текущей версии анализа решения отдельно не выделяются. Итоги встречи приведены в разделе «Краткое содержание».";

export interface ProtocolTask {
  id: string;
  /** Номер задачи в протоколе, начиная с 1. */
  number: number;
  title: string;
  /** Актуальное значение: ручное уточнение, если оно есть, иначе исходное значение AI. */
  assignee: string | null;
  deadline: string | null;
  /** Исходные значения AI-анализа (не перезаписываются). */
  originalAssignee: string | null;
  originalDeadline: string | null;
  assigneeManual: boolean;
  deadlineManual: boolean;
  /** Цитата-основание всегда остаётся исходной и не зависит от ручных правок. */
  evidence: string;
}

/** Единая структура актуального протокола для всех форматов экспорта и копирования. */
export interface MeetingProtocol {
  generatedAt: Date;
  summary: string;
  tasks: ProtocolTask[];
  hasManualEdits: boolean;
}

/** Актуальное значение поля задачи: ручное уточнение, если оно есть, иначе исходное AI. */
export function resolveTaskField(
  original: string | null,
  override: string | undefined,
): { value: string | null; manual: boolean } {
  if (typeof override !== "string") return { value: original, manual: false };
  const normalized = normalizeWhitespace(override);
  if (!normalized || normalized === original) return { value: original, manual: false };
  return { value: normalized, manual: true };
}

/**
 * Собирает актуальный протокол из неизменённого результата AI и ручных уточнений.
 * Оригинальный MeetingAnalysis не мутируется.
 */
export function buildMeetingProtocol(
  analysis: MeetingAnalysis,
  overrides: TaskOverrides = {},
  generatedAt: Date = new Date(),
): MeetingProtocol {
  const tasks: ProtocolTask[] = analysis.tasks.map((task: MeetingTask, index) => {
    const override = overrides[task.id];
    const assignee = resolveTaskField(task.assignee, override?.assignee);
    const deadline = resolveTaskField(task.deadline, override?.deadline);
    return {
      id: task.id,
      number: index + 1,
      title: task.title,
      assignee: assignee.value,
      deadline: deadline.value,
      originalAssignee: task.assignee,
      originalDeadline: task.deadline,
      assigneeManual: assignee.manual,
      deadlineManual: deadline.manual,
      evidence: task.evidence,
    };
  });

  return {
    generatedAt,
    summary: analysis.summary,
    tasks,
    hasManualEdits: tasks.some((task) => task.assigneeManual || task.deadlineManual),
  };
}

/** Какие поля задачи уточнены вручную (для колонки «Ручное уточнение» в Excel). */
export function describeManualChanges(task: ProtocolTask): string {
  const parts: string[] = [];
  if (task.assigneeManual) parts.push(`Ответственный (${MANUAL_MARKER})`);
  if (task.deadlineManual) parts.push(`Срок (${MANUAL_MARKER})`);
  return parts.length > 0 ? parts.join("; ") : "—";
}

const reportDateFormatter = new Intl.DateTimeFormat("ru-RU", {
  day: "numeric",
  month: "long",
  year: "numeric",
});

/** «28 декабря 2026 г.» — дата формирования отчёта. */
export function formatReportDate(date: Date): string {
  return reportDateFormatter.format(date);
}

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

/** MeetingBrief-YYYY-MM-DD.ext — дата соответствует дате формирования файла. */
export function buildExportFilename(extension: "docx" | "pdf" | "xlsx" | "md", date: Date): string {
  const year = date.getFullYear();
  const month = pad2(date.getMonth() + 1);
  const day = pad2(date.getDate());
  return `MeetingBrief-${year}-${month}-${day}.${extension}`;
}

/** Убирает управляющие символы, не ломая переносы строк и табуляцию. */
export function stripUnsafeControlChars(value: string): string {
  return value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "");
}
