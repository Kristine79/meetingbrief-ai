"use client";

import { useState } from "react";
import { CalendarDays, ChevronDown, Quote, UserRound } from "lucide-react";

import { cn } from "@/lib/shared/cn";
import type { MeetingTask } from "@/lib/shared/schemas";

interface TaskCardProps {
  task: MeetingTask;
  index: number;
}

/**
 * Карточка задачи. Текст модели выводится только как текст React
 * (никакого dangerouslySetInnerHTML). Фрагмент встречи скрыт по умолчанию
 * и раскрывается кнопкой с aria-expanded/aria-controls.
 */
export function TaskCard({ task, index }: TaskCardProps) {
  const [expanded, setExpanded] = useState(false);
  const panelId = `task-evidence-${task.id}`;

  return (
    <li className="rounded-lg border border-default surface-soft px-4 py-4 transition-colors hover:border-strong sm:px-5 animate-slide">
      <div className="flex items-start gap-3.5">
        <span
          className="mt-[3px] w-5 shrink-0 text-mono tabular-nums tracking-[0.08em] text-muted"
          aria-hidden="true"
        >
          {String(index + 1).padStart(2, "0")}
        </span>

        <div className="min-w-0 flex-1">
          <h4 className="task-title">{task.title}</h4>

          <div className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-2">
            <div className="flex min-w-0 items-center gap-2">
              <div className="flex h-5 w-5 items-center justify-center rounded-full bg-primary-soft">
                <UserRound className="h-3 w-3 text-primary" aria-hidden="true" />
              </div>
              <div>
                <dt className="sr-only">Ответственный</dt>
                <dd className={cn("text-body", !task.assignee && "text-mono task-meta-empty")}>
                  {task.assignee ?? "Не указан"}
                </dd>
              </div>
            </div>

            <div className="flex min-w-0 items-center gap-2">
              <div className="flex h-5 w-5 items-center justify-center rounded-full bg-primary-soft">
                <CalendarDays className="h-3 w-3 text-primary" aria-hidden="true" />
              </div>
              <div>
                <dt className="sr-only">Срок</dt>
                <dd className={cn("text-body", !task.deadline && "text-mono task-meta-empty")}>
                  {task.deadline ?? "Не указан"}
                </dd>
              </div>
            </div>
          </div>

          <div className="mt-3.5">
            <button
              type="button"
              aria-expanded={expanded}
              aria-controls={panelId}
              onClick={() => setExpanded((value) => !value)}
              className="-ml-1 inline-flex min-h-[32px] items-center gap-1.5 rounded-md px-1 text-small font-medium text-primary transition-colors hover:bg-primary-soft hover:text-primary-active"
            >
              <Quote className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              Фрагмент встречи
              <ChevronDown
                className={cn(
                  "h-4 w-4 shrink-0 transition-transform duration-200 motion-reduce:transition-none",
                  expanded && "rotate-180",
                )}
                aria-hidden="true"
              />
            </button>

            <div id={panelId} hidden={!expanded} className="mt-2 animate-fade">
              <blockquote className="quote-text border-l-2 border-primary/45 py-0.5 pl-3.5">
                «{task.evidence}»
              </blockquote>
            </div>
          </div>
        </div>
      </div>
    </li>
  );
}
