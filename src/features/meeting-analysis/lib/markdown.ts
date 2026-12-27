import type { MeetingAnalysis, MeetingTask } from "@/lib/shared/schemas";

/** Экранирует inline-разметку Markdown в пользовательском/модельном тексте. */
export function escapeMarkdownInline(value: string): string {
  return value.replace(/([\\`*_{}[\]<>#|])/g, "\\$1");
}

export function formatTasksAsMarkdown(tasks: MeetingTask[]): string {
  if (tasks.length === 0) return "Задач не найдено.";

  return tasks
    .map((task, index) => {
      const assignee = task.assignee ? escapeMarkdownInline(task.assignee) : "не указан";
      const deadline = task.deadline ? escapeMarkdownInline(task.deadline) : "не указан";
      return [
        `${index + 1}. **${escapeMarkdownInline(task.title)}**`,
        `   - Ответственный: ${assignee}`,
        `   - Срок: ${deadline}`,
        `   - Фрагмент встречи: «${escapeMarkdownInline(task.evidence)}»`,
      ].join("\n");
    })
    .join("\n\n");
}

export function formatMeetingAnalysisAsMarkdown(analysis: MeetingAnalysis): string {
  return [
    "# MeetingBrief — итоги встречи",
    "",
    "## Краткое резюме",
    "",
    escapeMarkdownInline(analysis.summary),
    "",
    `## Задачи (${analysis.tasks.length})`,
    "",
    formatTasksAsMarkdown(analysis.tasks),
    "",
  ].join("\n");
}

export function buildMarkdownFilename(date: Date = new Date()): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  const year = date.getFullYear();
  const month = pad(date.getMonth() + 1);
  const day = pad(date.getDate());
  const hours = pad(date.getHours());
  const minutes = pad(date.getMinutes());
  return `meetingbrief-${year}-${month}-${day}-${hours}${minutes}.md`;
}
