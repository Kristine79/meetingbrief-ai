"use client";

import type { FormEvent, KeyboardEvent } from "react";
import { CircleAlert, FileText, LoaderCircle, ShieldCheck, Sparkles, Trash2 } from "lucide-react";

import { cn } from "@/lib/shared/cn";
import { formatCharacterCount } from "@/lib/shared/transcript";

import type { AnalysisStatus } from "../hooks/use-meeting-analysis";
import { TRANSCRIPT_PLACEHOLDER } from "../lib/example";

interface TranscriptPanelProps {
  transcript: string;
  status: AnalysisStatus;
  validationError: string | null;
  maxLength: number;
  canUndoClear: boolean;
  onTranscriptChange: (value: string) => void;
  onLoadExample: () => void;
  onClear: () => void;
  onUndoClear: () => void;
  onSubmit: () => void;
  isDemo?: boolean;
}

export function TranscriptPanel({
  transcript,
  status,
  validationError,
  maxLength,
  canUndoClear,
  onTranscriptChange,
  onLoadExample,
  onClear,
  onUndoClear,
  onSubmit,
  isDemo = false,
}: TranscriptPanelProps) {
  const isLoading = status === "loading";
  const isOverLimit = transcript.length > maxLength;
  const usagePercent = Math.min(100, Math.round((transcript.length / maxLength) * 100));
  const hasText = transcript.length > 0;

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isLoading) return;
    onSubmit();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      if (!isLoading) onSubmit();
    }
  };

  return (
    <section
      aria-labelledby="transcript-heading"
      className="min-w-0 rounded-xl border border-default surface shadow-card sm:p-7 lg:sticky lg:top-6"
    >
      <form onSubmit={handleSubmit} noValidate>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="eyebrow">01 · Исходный текст</p>
            <h2 id="transcript-heading" className="mt-1.5 heading text-ink sm:text-[26px]">
              Расшифровка встречи
            </h2>
          </div>
          <button
            type="button"
            onClick={onLoadExample}
            disabled={isLoading}
            className="-mr-2 inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-md px-2 text-[13px] font-medium text-primary transition-colors hover:bg-primary-soft disabled:cursor-not-allowed disabled:opacity-45 disabled:hover:bg-transparent"
          >
            <FileText className="h-3.5 w-3.5" aria-hidden="true" />
            Загрузить пример
          </button>
        </div>

        <p className="mt-2 max-w-[480px] text-body">
          Диалог, заметки или тезисы. Имена, «завтра» и «к пятнице» сохранятся в той форме, в какой
          прозвучали.
        </p>

        <label htmlFor="transcript" className="sr-only">
          Текст расшифровки встречи
        </label>
        <textarea
          id="transcript"
          name="transcript"
          value={transcript}
          onChange={(event) => onTranscriptChange(event.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={TRANSCRIPT_PLACEHOLDER}
          spellCheck={false}
          aria-invalid={validationError ? true : undefined}
          aria-describedby={
            validationError ? "transcript-counter transcript-error" : "transcript-counter"
          }
          className={cn(
            "mt-5 block min-h-[var(--textarea-min-h)] w-full resize-y rounded-lg border bg-surface-soft px-4 py-3.5 text-body shadow-[inset_0_1px_2px_rgba(30,37,33,0.04)] transition-colors placeholder:text-muted focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/15",
            validationError ? "border-error" : "border-default",
          )}
        />

        <div className="mt-2 flex items-center justify-between gap-3 text-small">
          <span className="hidden font-mono tracking-wide sm:inline">Ctrl + Enter — запустить</span>
          <span
            id="transcript-counter"
            className={cn("ml-auto tabular-nums", isOverLimit && "font-semibold text-error")}
          >
            {formatCharacterCount(transcript.length)} / {formatCharacterCount(maxLength)} символов
          </span>
        </div>

        <div
          className="mt-2 h-[3px] w-full overflow-hidden rounded-full bg-default/70"
          aria-hidden="true"
        >
          <div
            className={cn(
              "h-full rounded-full transition-[width] duration-300",
              isOverLimit ? "bg-error" : "bg-primary/70",
            )}
            style={{ width: `${usagePercent}%` }}
          />
        </div>

        {validationError ? (
          <p
            id="transcript-error"
            role="alert"
            className="mt-3 flex items-start gap-2 text-body text-error"
          >
            <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{validationError}</span>
          </p>
        ) : null}

        <div className="mt-4 flex items-start gap-2.5 rounded-lg border border-primary-soft bg-primary-soft px-3.5 py-3 text-body">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
          <p>
            {isDemo
              ? "Демо-режим работает без внешних AI-запросов. Результаты формируются локально для проверки интерфейса."
              : "Текст передаётся внешнему AI-провайдеру для анализа. Не вставляйте конфиденциальную информацию без соответствующего разрешения."}
          </p>
        </div>

        <div className="mt-5 flex flex-col gap-2.5 sm:flex-row sm:items-stretch">
          <button
            type="submit"
            disabled={isLoading}
            className="inline-flex control-lg flex-1 items-center justify-center gap-2 rounded-lg bg-primary px-5 text-body font-medium text-on-primary transition-colors hover:bg-primary-active disabled:cursor-progress disabled:opacity-70"
          >
            {isLoading ? (
              <>
                <LoaderCircle
                  className="h-4 w-4 animate-spin motion-reduce:animate-none"
                  aria-hidden="true"
                />
                Анализируем встречу…
              </>
            ) : (
              <>
                <Sparkles className="h-4 w-4" aria-hidden="true" />
                Составить протокол
              </>
            )}
          </button>

          {hasText ? (
            <button
              type="button"
              onClick={onClear}
              disabled={isLoading}
              className="inline-flex control-md items-center justify-center gap-2 rounded-lg border border-default surface px-4 text-body font-medium text-ink-soft transition-colors hover:border-strong hover:text-ink disabled:cursor-not-allowed disabled:opacity-45"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              Очистить
            </button>
          ) : null}
          {!hasText && canUndoClear ? (
            <button
              type="button"
              onClick={onUndoClear}
              className="inline-flex control-md items-center justify-center gap-2 rounded-lg border border-default surface px-4 text-body font-medium text-primary transition-colors hover:border-strong"
            >
              Отменить очистку
            </button>
          ) : null}
        </div>
      </form>
    </section>
  );
}
