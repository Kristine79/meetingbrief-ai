"use client";

import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import {
  CalendarDays,
  Check,
  ChevronDown,
  Pencil,
  PencilLine,
  Quote,
  RotateCcw,
  Search,
  UserRound,
  X,
  type LucideIcon,
} from "lucide-react";

import { MAX_ASSIGNEE_LENGTH, MAX_DEADLINE_LENGTH } from "@/lib/shared/constants";
import { cn } from "@/lib/shared/cn";
import type { MeetingTask } from "@/lib/shared/schemas";

import { normalizeOverrideInput } from "../hooks/use-task-overrides";
import { resolveTaskField, type TaskOverride, type TaskOverrideField } from "../lib/protocol";

interface TaskCardProps {
  task: MeetingTask;
  index: number;
  override?: TaskOverride;
  onSaveOverride: (taskId: string, field: TaskOverrideField, value: string) => void;
  onResetOverride: (taskId: string, field: TaskOverrideField) => void;
  onShowSource: (task: MeetingTask) => void;
  sourceShown: boolean;
}

interface FieldConfig {
  label: string;
  editAria: string;
  saveAria: string;
  cancelAria: string;
  resetAria: string;
  emptyLabel: string;
  placeholder: string;
  hint?: string;
  maxLength: number;
  icon: LucideIcon;
}

const FIELD_CONFIG: Record<TaskOverrideField, FieldConfig> = {
  assignee: {
    label: "Ответственный",
    editAria: "Изменить ответственного",
    saveAria: "Сохранить ответственного",
    cancelAria: "Отменить изменение ответственного",
    resetAria: "Вернуть исходного ответственного",
    emptyLabel: "Не указан",
    placeholder: "Укажите ответственного",
    maxLength: MAX_ASSIGNEE_LENGTH,
    icon: UserRound,
  },
  deadline: {
    label: "Срок",
    editAria: "Изменить срок",
    saveAria: "Сохранить срок",
    cancelAria: "Отменить изменение срока",
    resetAria: "Вернуть исходный срок",
    emptyLabel: "Не указан",
    placeholder: "Например, до пятницы",
    hint: "Можно писать словами: «До пятницы», «Завтра», «15 января», «После согласования».",
    maxLength: MAX_DEADLINE_LENGTH,
    icon: CalendarDays,
  },
};

const FIELD_ORDER: readonly TaskOverrideField[] = ["assignee", "deadline"];

interface EditableFieldProps {
  taskId: string;
  field: TaskOverrideField;
  original: string | null;
  override: string | undefined;
  onSave: (value: string) => void;
  onReset: () => void;
}

/**
 * Поле ответственного или срока: обычный текст, inline-редактирование
 * с сохранением/отменой, пометка «Уточнено вручную» и возврат к значению AI.
 * Исходное значение task не изменяется — оно приходит из неизменённого результата.
 */
function EditableField({ taskId, field, original, override, onSave, onReset }: EditableFieldProps) {
  const config = FIELD_CONFIG[field];
  const effective = resolveTaskField(original, override);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const editButtonRef = useRef<HTMLButtonElement | null>(null);
  const Icon = config.icon;

  const inputId = `task-${taskId}-${field}-input`;
  const errorId = `${inputId}-error`;

  useEffect(() => {
    if (!editing) return;
    const input = inputRef.current;
    if (!input) return;
    input.focus();
    input.select();
  }, [editing]);

  const startEditing = () => {
    setDraft(effective.value ?? "");
    setError(null);
    setEditing(true);
  };

  const returnFocusToEdit = () => {
    window.requestAnimationFrame(() => editButtonRef.current?.focus());
  };

  const cancelEditing = () => {
    setEditing(false);
    setError(null);
    returnFocusToEdit();
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const normalized = normalizeOverrideInput(draft);
    if (!normalized) {
      setError("Введите значение или нажмите «Отмена».");
      inputRef.current?.focus();
      return;
    }
    if (normalized.length > config.maxLength) {
      setError(`Слишком длинное значение — не более ${config.maxLength} символов.`);
      inputRef.current?.focus();
      return;
    }

    // Если значение не изменилось, onSave сам снимет лишний override или оставит текущий.
    onSave(normalized);
    setEditing(false);
    setError(null);
    returnFocusToEdit();
  };

  const handleInputKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      cancelEditing();
    }
  };

  return (
    <div className="flex min-w-0 items-start gap-2">
      <div
        className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary-soft"
        aria-hidden="true"
      >
        <Icon className="h-3 w-3 text-primary" />
      </div>

      <div className="min-w-0 flex-1">
        {editing ? (
          <form onSubmit={handleSubmit} noValidate>
            <label htmlFor={inputId} className="sr-only">
              {config.label}
            </label>
            <input
              ref={inputRef}
              id={inputId}
              name={`${field}-${taskId}`}
              type="text"
              value={draft}
              onChange={(event) => {
                setDraft(event.target.value);
                if (error) setError(null);
              }}
              onKeyDown={handleInputKeyDown}
              maxLength={config.maxLength}
              placeholder={config.placeholder}
              autoComplete="off"
              spellCheck={false}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? errorId : undefined}
              className={cn(
                "block min-h-[36px] w-full rounded-md border bg-surface px-2.5 py-1.5 text-body text-text shadow-[inset_0_1px_2px_rgba(30,37,33,0.04)] transition-colors placeholder:text-text-muted focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/15",
                error ? "border-error" : "border-border-strong",
              )}
            />

            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              <button
                type="submit"
                aria-label={config.saveAria}
                className="inline-flex min-h-[34px] items-center gap-1 rounded-md bg-primary px-2.5 text-[12.5px] font-medium text-on-primary transition-colors hover:bg-primary-active"
              >
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                Сохранить
              </button>
              <button
                type="button"
                onClick={cancelEditing}
                aria-label={config.cancelAria}
                className="inline-flex min-h-[34px] items-center gap-1 rounded-md border border-default bg-surface px-2.5 text-[12.5px] font-medium text-text-2 transition-colors hover:border-primary/40 hover:text-primary"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
                Отмена
              </button>
            </div>

            {error ? (
              <p id={errorId} role="alert" className="mt-1.5 text-[12px] leading-snug text-error">
                {error}
              </p>
            ) : null}

            {config.hint ? (
              <p className="mt-1.5 text-[11.5px] leading-snug text-text-muted">{config.hint}</p>
            ) : null}
          </form>
        ) : (
          <>
            <div className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5">
              <dt className="sr-only">{config.label}</dt>
              <dd
                className={cn(
                  "min-w-0 break-words text-body",
                  effective.value === null && "text-mono task-meta-empty",
                )}
              >
                {effective.value ?? config.emptyLabel}
              </dd>
              <button
                ref={editButtonRef}
                type="button"
                onClick={startEditing}
                aria-label={config.editAria}
                title={config.editAria}
                className="-my-1 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-text-muted transition-colors hover:bg-primary-soft hover:text-primary"
              >
                <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>

            {effective.manual ? (
              <div className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-1">
                <span className="inline-flex items-center gap-1 text-[12px] font-medium leading-snug text-primary">
                  <PencilLine className="h-3 w-3 shrink-0" aria-hidden="true" />
                  Уточнено вручную
                </span>
                <button
                  type="button"
                  onClick={() => {
                    onReset();
                    // Кнопка «Вернуть исходное» исчезает вместе с пометкой — возвращаем фокус на карандаш.
                    returnFocusToEdit();
                  }}
                  aria-label={config.resetAria}
                  className="-my-1 inline-flex min-h-[30px] items-center gap-1 rounded-sm text-[12px] font-medium leading-snug text-text-muted underline decoration-border-strong underline-offset-2 transition-colors hover:text-primary"
                >
                  <RotateCcw className="h-3 w-3 shrink-0" aria-hidden="true" />
                  Вернуть исходное
                </button>
              </div>
            ) : null}
          </>
        )}
      </div>
    </div>
  );
}

/**
 * Карточка задачи. Текст модели выводится только как текст React
 * (никакого dangerouslySetInnerHTML). Фрагмент встречи скрыт по умолчанию
 * и раскрывается кнопкой с aria-expanded/aria-controls.
 */
export function TaskCard({
  task,
  index,
  override,
  onSaveOverride,
  onResetOverride,
  onShowSource,
  sourceShown,
}: TaskCardProps) {
  const [expanded, setExpanded] = useState(false);
  const panelId = `task-evidence-${task.id}`;

  return (
    <li className="rounded-lg border border-default surface-soft px-4 py-4 transition-colors hover:border-border-strong sm:px-5 animate-slide">
      <div className="flex items-start gap-3.5">
        <span
          className="mt-[3px] w-5 shrink-0 text-mono tabular-nums tracking-[0.08em] text-text-muted"
          aria-hidden="true"
        >
          {String(index + 1).padStart(2, "0")}
        </span>

        <div className="min-w-0 flex-1">
          <h4 className="task-title">{task.title}</h4>

          <dl className="mt-3 grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2">
            {FIELD_ORDER.map((field) => (
              <EditableField
                key={field}
                taskId={task.id}
                field={field}
                original={task[field]}
                override={override?.[field]}
                onSave={(value) => onSaveOverride(task.id, field, value)}
                onReset={() => onResetOverride(task.id, field)}
              />
            ))}
          </dl>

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
              <button
                type="button"
                aria-pressed={sourceShown}
                onClick={() => onShowSource(task)}
                className={cn(
                  "mt-2.5 inline-flex min-h-[36px] items-center gap-1.5 rounded-md border px-2.5 text-small font-medium transition-colors",
                  sourceShown
                    ? "border-primary/45 bg-primary-soft text-primary"
                    : "border-default bg-surface text-primary hover:border-primary/40 hover:bg-primary-soft",
                )}
              >
                <Search className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                Показать источник
              </button>
            </div>
          </div>
        </div>
      </div>
    </li>
  );
}
