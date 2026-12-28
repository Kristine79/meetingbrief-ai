"use client";

import { CircleAlert, ListChecks, LoaderCircle, RotateCcw, TriangleAlert } from "lucide-react";

import { formatTaskCount } from "@/lib/shared/format";
import type { MeetingAnalysis } from "@/lib/shared/schemas";

import type { AnalysisError, AnalysisStatus } from "../hooks/use-meeting-analysis";
import type { TaskOverrideField, TaskOverrides } from "../lib/protocol";
import { ResultActions } from "./ResultActions";
import { TaskCard } from "./TaskCard";

interface ResultPanelProps {
  status: AnalysisStatus;
  result: MeetingAnalysis | null;
  error: AnalysisError | null;
  isStale: boolean;
  canUseResult: boolean;
  onRetry: () => void;
  overrides: TaskOverrides;
  onSaveOverride: (taskId: string, field: TaskOverrideField, value: string) => void;
  onResetOverride: (taskId: string, field: TaskOverrideField) => void;
  onShowSource: (task: MeetingAnalysis["tasks"][number]) => void;
  activeSourceTaskId: string | null;
}

const HIGHLIGHTS = [
  {
    number: "01",
    title: "Краткое резюме",
    text: "Главные договорённости встречи в одном-двух предложениях.",
  },
  {
    number: "02",
    title: "Задачи",
    text: "Что сделать, кто ответственный и к какому сроку — если это прозвучало.",
  },
  {
    number: "03",
    title: "Фрагмент встречи",
    text: "Цитата-основание у каждой задачи, чтобы результат можно было проверить.",
  },
] as const;

export function ResultPanel({
  status,
  result,
  error,
  isStale,
  canUseResult,
  onRetry,
  overrides,
  onSaveOverride,
  onResetOverride,
  onShowSource,
  activeSourceTaskId,
}: ResultPanelProps) {
  const showSuccess = status === "success" && result !== null;

  return (
    <section
      aria-labelledby="result-heading"
      className="min-w-0 rounded-xl border border-default surface px-[var(--pane-pad-x)] py-[var(--pane-pad-y)] shadow-card"
    >
      <div className="flex items-start justify-between gap-4 border-b border-default pb-4">
        <div className="min-w-0">
          <p className="eyebrow">02 · Результат</p>
          <h2 id="result-heading" className="mt-1.5 heading text-ink sm:text-[26px]">
            Итоги встречи
          </h2>
        </div>
        {showSuccess ? (
          <span className="mt-1 inline-flex shrink-0 items-center rounded-full border border-primary-soft bg-primary-soft px-3 py-1 text-small font-medium text-primary">
            {formatTaskCount(result.tasks.length)}
          </span>
        ) : null}
      </div>

      <div className="pt-5">
        {status === "idle" ? <IdleState /> : null}
        {status === "loading" ? <LoadingState /> : null}
        {status === "error" ? <ErrorState error={error} onRetry={onRetry} /> : null}
        {showSuccess ? (
          <SuccessState
            result={result}
            isStale={isStale}
            canUseResult={canUseResult}
            overrides={overrides}
            onSaveOverride={onSaveOverride}
            onResetOverride={onResetOverride}
            onShowSource={onShowSource}
            activeSourceTaskId={activeSourceTaskId}
          />
        ) : null}
      </div>
    </section>
  );
}

function IdleState() {
  return (
    <div className="flex min-h-[420px] flex-col justify-center py-4 sm:min-h-[460px] animate-fade">
      <p className="eyebrow text-primary">Здесь появится протокол</p>
      <p className="mt-3 max-w-[460px] heading text-ink sm:text-[28px]">
        Резюме и задачи — только из того, что прозвучало на встрече.
      </p>
      <p className="mt-3 max-w-[470px] text-body">
        Вставьте расшифровку слева и нажмите «Составить протокол». Ответственных и сроки сервис не
        придумывает: если их не назвали, так и будет указано.
      </p>

      <ul className="mt-7 border-t border-default">
        {HIGHLIGHTS.map((item) => (
          <li key={item.number} className="flex items-start gap-4 border-b border-default py-3.5">
            <span className="mt-0.5 shrink-0 text-mono tracking-[0.12em] text-primary">
              {item.number}
            </span>
            <div className="min-w-0">
              <p className="text-[14px] font-semibold text-ink">{item.title}</p>
              <p className="mt-0.5 text-body">{item.text}</p>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function LoadingState() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex min-h-[420px] flex-col justify-center py-4 sm:min-h-[460px] animate-fade"
    >
      <span className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-primary-soft bg-primary-soft text-primary">
        <LoaderCircle
          className="h-5 w-5 animate-spin motion-reduce:animate-none"
          aria-hidden="true"
        />
      </span>
      <p className="mt-5 heading text-ink">Анализируем встречу</p>
      <p className="mt-2.5 max-w-[450px] text-body">
        Выделяем договорённости и задачи, затем сверяем каждую формулировку с текстом. Обычно это
        занимает несколько секунд.
      </p>
      <div className="mt-7 max-w-[450px] space-y-2.5" aria-hidden="true">
        <div className="h-3 w-11/12 animate-pulse rounded-full bg-default/80 motion-reduce:animate-none" />
        <div className="h-3 w-3/4 animate-pulse rounded-full bg-default/70 motion-reduce:animate-none" />
        <div className="mt-4 h-14 animate-pulse rounded-lg bg-default/35 motion-reduce:animate-none" />
        <div className="h-14 animate-pulse rounded-lg bg-default/35 motion-reduce:animate-none" />
      </div>
    </div>
  );
}

function ErrorState({ error, onRetry }: { error: AnalysisError | null; onRetry: () => void }) {
  return (
    <div
      role="alert"
      className="flex min-h-[420px] flex-col items-start justify-center py-4 sm:min-h-[460px] animate-fade"
    >
      <span className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-error-soft bg-error-soft text-error">
        <CircleAlert className="h-5 w-5" aria-hidden="true" />
      </span>
      <p className="eyebrow mt-5 text-error">Анализ не выполнен</p>
      <h3 className="mt-2 heading text-ink sm:text-[27px]">Не удалось составить протокол</h3>
      <p className="mt-2.5 max-w-[480px] text-body">
        {error?.message ?? "Сервис временно недоступен. Попробуйте повторить анализ."}
      </p>
      <p className="mt-2 max-w-[480px] text-body text-muted">
        Текст расшифровки сохранён — можно повторить попытку, он не потеряется.
      </p>
      {error?.requestId ? (
        <p className="mt-3 text-mono text-muted">Код обращения: {error.requestId}</p>
      ) : null}
      <button
        type="button"
        onClick={onRetry}
        className="mt-6 inline-flex control-md items-center justify-center gap-2 rounded-lg bg-primary px-5 text-body font-medium text-on-primary transition-colors hover:bg-primary-active"
      >
        <RotateCcw className="h-4 w-4" aria-hidden="true" />
        Повторить анализ
      </button>
    </div>
  );
}

interface SuccessStateProps {
  result: MeetingAnalysis;
  isStale: boolean;
  canUseResult: boolean;
  overrides: TaskOverrides;
  onSaveOverride: (taskId: string, field: TaskOverrideField, value: string) => void;
  onResetOverride: (taskId: string, field: TaskOverrideField) => void;
  onShowSource: (task: MeetingAnalysis["tasks"][number]) => void;
  activeSourceTaskId: string | null;
}

function SuccessState({
  result,
  isStale,
  canUseResult,
  overrides,
  onSaveOverride,
  onResetOverride,
  onShowSource,
  activeSourceTaskId,
}: SuccessStateProps) {
  return (
    <div className="animate-rise">
      <p className="sr-only" role="status">
        Протокол готов: {formatTaskCount(result.tasks.length)}.
      </p>

      {isStale ? (
        <div
          role="status"
          className="mb-5 flex items-start gap-2.5 rounded-lg border border-warning-soft bg-warning-soft px-3.5 py-3 text-body text-warning"
        >
          <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <p>
            Текст расшифровки изменился после запуска. Протокол ниже относится к прежней версии —
            запустите анализ снова, чтобы обновить его и разблокировать копирование.
          </p>
        </div>
      ) : null}

      <section aria-labelledby="summary-heading">
        <h3 id="summary-heading" className="eyebrow">
          Краткое резюме
        </h3>
        <p className="mt-2.5 summary-text">{result.summary}</p>
      </section>

      <section aria-labelledby="tasks-heading" className="mt-6 border-t border-default pt-5">
        <h3 id="tasks-heading" className="section-title text-ink">
          Задачи
        </h3>

        {result.tasks.length > 0 ? (
          <ol className="mt-4 space-y-3">
            {result.tasks.map((task, index) => (
              <TaskCard
                key={task.id}
                task={task}
                index={index}
                override={overrides[task.id]}
                onSaveOverride={onSaveOverride}
                onResetOverride={onResetOverride}
                onShowSource={onShowSource}
                sourceShown={activeSourceTaskId === task.id}
              />
            ))}
          </ol>
        ) : (
          <EmptyTasks />
        )}
      </section>

      <div className="mt-6">
        <ResultActions
          result={result}
          overrides={overrides}
          canUseResult={canUseResult}
          isStale={isStale}
        />
      </div>
    </div>
  );
}

function EmptyTasks() {
  return (
    <div className="mt-4 rounded-lg border border-strong surface-soft px-5 py-7 text-center">
      <span className="mx-auto inline-flex h-10 w-10 items-center justify-center rounded-full border border-primary-soft bg-primary-soft text-primary">
        <ListChecks className="h-5 w-5" aria-hidden="true" />
      </span>
      <p className="mt-3 heading text-ink">Задач не найдено</p>
      <p className="mx-auto mt-1.5 max-w-[400px] text-body">
        В расшифровке нет явных договорённостей о действиях. Если задачи точно были, проверьте
        формулировки в тексте и попробуйте снова.
      </p>
    </div>
  );
}
