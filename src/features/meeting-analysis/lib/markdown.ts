import {
  MANUAL_MARKER,
  buildExportFilename,
  formatReportDate,
  type MeetingProtocol,
  type ProtocolTask,
} from "./protocol";

/** Экранирует inline-разметку Markdown в пользовательском/модельном тексте. */
export function escapeMarkdownInline(value: string): string {
  return value.replace(/([\\`*_{}[\]<>#|])/g, "\\$1");
}

export function formatTasksAsMarkdown(tasks: readonly ProtocolTask[]): string {
  if (tasks.length === 0) return "Задач не найдено.";

  return tasks
    .map((task, index) => {
      const assignee = task.assignee ? escapeMarkdownInline(task.assignee) : "не указан";
      const deadline = task.deadline ? escapeMarkdownInline(task.deadline) : "не указан";
      const assigneeMarker = task.assigneeManual ? ` (${MANUAL_MARKER})` : "";
      const deadlineMarker = task.deadlineManual ? ` (${MANUAL_MARKER})` : "";
      return [
        `${index + 1}. **${escapeMarkdownInline(task.title)}**`,
        `   - Ответственный: ${assignee}${assigneeMarker}`,
        `   - Срок: ${deadline}${deadlineMarker}`,
        `   - Фрагмент встречи: «${escapeMarkdownInline(task.evidence)}»`,
      ].join("\n");
    })
    .join("\n\n");
}

/** Markdown-версия актуального протокола (исходный AI-результат + ручные уточнения). */
export function formatProtocolAsMarkdown(protocol: MeetingProtocol): string {
  return [
    "# MeetingBrief — итоги встречи",
    "",
    `Дата формирования отчёта: ${formatReportDate(protocol.generatedAt)}.`,
    "",
    "## Краткое резюме",
    "",
    escapeMarkdownInline(protocol.summary),
    "",
    `## Задачи (${protocol.tasks.length})`,
    "",
    formatTasksAsMarkdown(protocol.tasks),
    "",
  ].join("\n");
}

export function buildMarkdownFilename(date: Date = new Date()): string {
  return buildExportFilename("md", date);
}
