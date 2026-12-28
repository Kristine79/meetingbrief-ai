"use client";

import { useCallback, useEffect, useMemo, useRef, type FormEvent, type KeyboardEvent } from "react";
import {
  CircleAlert,
  FileText,
  LoaderCircle,
  LocateFixed,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";

import { cn } from "@/lib/shared/cn";
import { formatCharacterCount } from "@/lib/shared/transcript";

import type { AnalysisStatus } from "../hooks/use-meeting-analysis";
import {
  findEvidenceMatches,
  getEvidenceContext,
  type EvidenceContext,
  type EvidenceMatch,
} from "../lib/evidence";
import { TRANSCRIPT_PLACEHOLDER } from "../lib/example";

export interface SourceRequest {
  taskId: string;
  evidence: string;
  /** Увеличивается при каждом клике «Показать источник», чтобы повторить прокрутку. */
  nonce: number;
}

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
  sourceRequest?: SourceRequest | null;
  onCloseSource?: () => void;
}

interface SourceContextEntry {
  match: EvidenceMatch;
  context: EvidenceContext;
}

function SourceContextText({ context }: { context: EvidenceContext }) {
  return (
    <>
      {context.truncatedBefore ? "…" : null}
      {context.before}
      <mark className="rounded-[3px] bg-[#f3e2a0] px-0.5 font-medium text-text">
        {context.matched}
      </mark>
      {context.after}
      {context.truncatedAfter ? "…" : null}
    </>
  );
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
  sourceRequest = null,
  onCloseSource,
}: TranscriptPanelProps) {
  const isLoading = status === "loading";
  const isOverLimit = transcript.length > maxLength;
  const usagePercent = Math.min(100, Math.round((transcript.length / maxLength) * 100));
  const hasText = transcript.length > 0;

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const sectionRef = useRef<HTMLElement | null>(null);
  const lastRevealedNonceRef = useRef<number | null>(null);

  // Поиск идёт по текущему тексту в поле; исходный транскрипт не изменяется.
  const source = useMemo(() => {
    if (!sourceRequest) return null;
    const result = findEvidenceMatches(transcript, sourceRequest.evidence);
    const entries: SourceContextEntry[] = result.matches.map((match) => ({
      match,
      context: getEvidenceContext(transcript, match),
    }));
    return { total: result.total, entries };
  }, [sourceRequest, transcript]);

  /** Выделяет конкретное совпадение в textarea и прокручивает поле к нему. */
  const revealMatch = useCallback(
    (match: EvidenceMatch, options?: { scrollPanel?: boolean }) => {
      const textarea = textareaRef.current;
      if (!textarea) return;

      if (options?.scrollPanel) {
        const reduceMotion =
          typeof window.matchMedia === "function" &&
          window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        sectionRef.current?.scrollIntoView({
          behavior: reduceMotion ? "auto" : "smooth",
          block: "nearest",
        });
      }

      textarea.focus({ preventScroll: true });
      textarea.setSelectionRange(match.start, match.end);

      // Приблизительная прокрутка внутри поля к строке с совпадением.
      const before = transcript.slice(0, match.start);
      const lineIndex = before.match(/\n/g)?.length ?? 0;
      const totalLines = (transcript.match(/\n/g)?.length ?? 0) + 1;
      const lineHeight = totalLines > 0 ? textarea.scrollHeight / totalLines : 0;
      textarea.scrollTop = Math.max(0, lineIndex * lineHeight - textarea.clientHeight / 3);
    },
    [transcript],
  );

  // Однозначное совпадение показываем автоматически; при нескольких совпадениях
  // ничего не выбираем за пользователя — только показываем контексты.
  useEffect(() => {
    if (!sourceRequest) {
      lastRevealedNonceRef.current = null;
      return;
    }
    if (lastRevealedNonceRef.current === sourceRequest.nonce) return;
    lastRevealedNonceRef.current = sourceRequest.nonce;

    const result = findEvidenceMatches(transcript, sourceRequest.evidence);
    const singleMatch = result.total === 1 ? result.matches[0] : undefined;
    if (!singleMatch) return;

    const frame = window.requestAnimationFrame(() => {
      revealMatch(singleMatch, { scrollPanel: true });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [revealMatch, sourceRequest, transcript]);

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
      ref={sectionRef}
      aria-labelledby="transcript-heading"
      className="min-w-0 scroll-mt-6 rounded-xl border border-default surface px-[var(--pane-pad-x)] py-[var(--pane-pad-y)] shadow-card lg:sticky lg:top-6"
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
          ref={textareaRef}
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

        {sourceRequest && source ? (
          <div
            role="region"
            aria-label="Проверка источника цитаты"
            className="mt-3 animate-fade rounded-lg border border-primary/35 bg-primary-soft/60 px-3.5 py-3"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="eyebrow text-primary">Проверка источника</p>
                <p role="status" className="mt-1 text-[13px] font-medium leading-snug text-text">
                  {source.total === 0
                    ? "Фрагмент не найден в текущем тексте"
                    : source.total === 1
                      ? "Найдено одно совпадение в тексте"
                      : `Найдено совпадений: ${source.total} — совпадение не выбрано автоматически`}
                </p>
              </div>
              {onCloseSource ? (
                <button
                  type="button"
                  onClick={onCloseSource}
                  aria-label="Закрыть проверку источника"
                  title="Закрыть"
                  className="-mr-1.5 -mt-1 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-text-muted transition-colors hover:bg-surface hover:text-primary"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              ) : null}
            </div>

            {source.total === 0 ? (
              <p className="mt-2 text-[13px] leading-[1.55] text-text-2">
                Возможно, расшифровка изменилась после анализа. Проверьте текст или запустите анализ
                заново — цитата в задаче осталась прежней.
              </p>
            ) : null}

            {source.total === 1 && source.entries[0] ? (
              <div className="mt-2 rounded-md border border-default bg-surface px-3 py-2">
                <p className="break-words text-[13px] leading-[1.6] text-text-2">
                  <SourceContextText context={source.entries[0].context} />
                </p>
                <p className="mt-1.5 inline-flex items-center gap-1.5 text-[11.5px] leading-snug text-text-muted">
                  <LocateFixed className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  Фрагмент выделен в поле выше
                </p>
              </div>
            ) : null}

            {source.total > 1 ? (
              <>
                <p className="mt-1.5 text-[12.5px] leading-[1.55] text-text-2">
                  Цитата встречается в тексте несколько раз, поэтому мы не выбираем совпадение за
                  вас. Посмотрите контекст и откройте нужный фрагмент в поле.
                </p>
                <ul className="mt-2.5 space-y-2">
                  {source.entries.map((entry, index) => (
                    <li
                      key={`${entry.match.start}-${entry.match.end}`}
                      className="rounded-md border border-default bg-surface px-3 py-2"
                    >
                      <p className="font-mono text-[11px] uppercase tracking-[0.1em] text-text-muted">
                        Совпадение {index + 1}
                      </p>
                      <p className="mt-1 break-words text-[13px] leading-[1.6] text-text-2">
                        <SourceContextText context={entry.context} />
                      </p>
                      <button
                        type="button"
                        onClick={() => revealMatch(entry.match)}
                        className="mt-1.5 inline-flex min-h-[32px] items-center gap-1.5 rounded-md text-[12.5px] font-medium text-primary underline-offset-2 transition-colors hover:underline"
                      >
                        <LocateFixed className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        Показать в тексте
                      </button>
                    </li>
                  ))}
                  {source.total > source.entries.length ? (
                    <li className="text-[12px] leading-snug text-text-muted">
                      Показаны первые {source.entries.length} из {source.total} совпадений —
                      уточните формулировку в тексте.
                    </li>
                  ) : null}
                </ul>
              </>
            ) : null}
          </div>
        ) : null}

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
