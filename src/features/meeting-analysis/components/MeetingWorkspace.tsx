"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ShieldCheck } from "lucide-react";

import { BrandMark } from "@/components/brand/BrandMark";
import type { MeetingAnalysis } from "@/lib/shared/schemas";

import {
  useMeetingAnalysis,
  type AnalysisError,
  type AnalysisStatus,
} from "../hooks/use-meeting-analysis";
import { EXAMPLE_TRANSCRIPT } from "../lib/example";
import { ResultPanel } from "./ResultPanel";
import { TranscriptPanel } from "./TranscriptPanel";

type DemoMode = "empty" | "draft" | "loading" | "success" | "noTasks" | "error" | "stale";
type DemoErrorKind = "timeout" | "rate" | "invalid";

interface MeetingWorkspaceProps {
  maxTranscriptLength: number;
  mode: "live" | "demo";
}

const DEMO_DRAFT = "Обсудили запуск. Нужно уточнить детали и вернуться к разговору позже.";

const DEMO_NO_TASKS_TRANSCRIPT = `Созвон по статусу проекта. Участники: Оля, Игорь и Марина.

Оля: Мы посмотрели метрики за неделю, сильных отклонений нет.
Игорь: Клиенты пока оставляют нейтральные отзывы, критичных проблем не поступало.
Марина: Команда продолжает наблюдение, но новых решений сегодня не принимали.
Оля: Договорились вернуться к обсуждению, если появятся новые данные.
Игорь: Пока просто фиксируем текущее состояние и продолжаем мониторинг без изменений процесса.`;

const DEMO_STALE_TRANSCRIPT = EXAMPLE_TRANSCRIPT + "\n\nДополнительно: уточнить бюджет до конца недели.";

const DEMO_SUCCESS_RESULT: MeetingAnalysis = {
  summary:
    "Команда подготовила запуск: назначены ответственные за финальный текст, подготовку макета и проверку лендинга.",
  tasks: [
    {
      id: "demo-1",
      title: "Подготовить финальный текст главной страницы",
      assignee: "Маша",
      deadline: "ко вторнику",
      evidence:
        "Маша, пожалуйста, доведи до конца текст для главной страницы. Давай до вторника.",
    },
    {
      id: "demo-2",
      title: "Собрать макет нового блока тарифов",
      assignee: "Игорь",
      deadline: "до среды",
      evidence:
        "Игорь, ты берёшь макет. Сделай вариант блока тарифов до среды.",
    },
    {
      id: "demo-3",
      title: "Проверить мобильную версию лендинга",
      assignee: "Даша",
      deadline: "в эту пятницу",
      evidence:
        "Даша, посмотри, пожалуйста, мобильную версию лендинга. Нужно закончить в эту пятницу.",
    },
    {
      id: "demo-4",
      title: "Согласовать финальный макет перед запуском",
      assignee: null,
      deadline: "до следующего созвона",
      evidence:
        "И ещё нужно будет согласовать финальный макет перед запуском. Это сделаем до следующего созвона.",
    },
  ],
};

const DEMO_NO_TASKS_RESULT: MeetingAnalysis = {
  summary:
    "Команда обсудила текущие метрики и состояние проекта; новых решений и задач не зафиксировали.",
  tasks: [],
};

function demoError(kind: DemoErrorKind): AnalysisError {
  if (kind === "rate") {
    return {
      code: "RATE_LIMITED",
      message:
        "За последний минуту отправлено слишком много запросов. Подождите немного и нажмите «Повторить».",
      requestId: "demo",
    };
  }
  if (kind === "invalid") {
    return {
      code: "INVALID_AI_RESPONSE",
      message:
        "Не получилось разобрать ответ. Транскрипт сохранён — попробуйте повторить сборку.",
      requestId: "demo",
    };
  }
  return {
    code: "PROVIDER_TIMEOUT",
    message:
      "Сборка заняла больше 45 секунд. Транскрипт остался в поле — попробуйте повторить.",
    requestId: "demo",
  };
}

const DEMO_CHIPS: { mode: DemoMode; label: string }[] = [
  { mode: "empty", label: "Пусто" },
  { mode: "draft", label: "Черновик" },
  { mode: "loading", label: "Загрузка" },
  { mode: "success", label: "Готово" },
  { mode: "noTasks", label: "Без задач" },
  { mode: "error", label: "Ошибка" },
  { mode: "stale", label: "Устарело" },
];

const DEMO_ERROR_OPTIONS: { value: DemoErrorKind; label: string }[] = [
  { value: "timeout", label: "Сервис не ответил" },
  { value: "rate", label: "Слишком много запросов" },
  { value: "invalid", label: "Неожиданный ответ" },
];

export function MeetingWorkspace({ maxTranscriptLength, mode }: MeetingWorkspaceProps) {
  const isDemoRoute = mode === "demo";
  const real = useMeetingAnalysis(maxTranscriptLength);
  const [demoMode, setDemoMode] = useState<DemoMode | null>(isDemoRoute ? "empty" : null);
  const [demoErrorKind, setDemoErrorKind] = useState<DemoErrorKind>("timeout");
  const [demoDraftText, setDemoDraftText] = useState(DEMO_DRAFT);
  const demoTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearDemoTimer = useCallback(() => {
    if (demoTimerRef.current) {
      clearTimeout(demoTimerRef.current);
      demoTimerRef.current = null;
    }
  }, []);

  useEffect(() => () => clearDemoTimer(), [clearDemoTimer]);

  const pickDemo = useCallback(
    (nextMode: DemoMode) => {
      clearDemoTimer();
      // On the demo route keep a state selected; on live (no panel) toggle-off is safe.
      setDemoMode((prev) => {
        if (prev === nextMode) return isDemoRoute ? "empty" : null;
        return nextMode;
      });
    },
    [clearDemoTimer, isDemoRoute],
  );

  const runDemoAnalyze = useCallback(() => {
    clearDemoTimer();
    setDemoMode("loading");
    demoTimerRef.current = setTimeout(() => {
      setDemoMode("success");
      demoTimerRef.current = null;
    }, 1400);
  }, [clearDemoTimer]);

  // Demo overrides (no real AI requests). The /demo route is always in demo mode.
  const isDemo = isDemoRoute || demoMode !== null;

  const status: AnalysisStatus = !isDemo
    ? real.status
    : demoMode === "loading"
      ? "loading"
      : demoMode === "success" || demoMode === "noTasks" || demoMode === "stale"
        ? "success"
        : demoMode === "error"
          ? "error"
          : "idle";

  const transcript = !isDemo
    ? real.transcript
    : demoMode === "empty"
      ? ""
      : demoMode === "draft"
        ? demoDraftText
        : demoMode === "noTasks"
          ? DEMO_NO_TASKS_TRANSCRIPT
          : demoMode === "stale"
            ? DEMO_STALE_TRANSCRIPT
            : EXAMPLE_TRANSCRIPT;

  const result: MeetingAnalysis | null = !isDemo
    ? real.result
    : demoMode === "success" || demoMode === "stale"
      ? DEMO_SUCCESS_RESULT
      : demoMode === "noTasks"
        ? DEMO_NO_TASKS_RESULT
        : null;

  const error: AnalysisError | null = !isDemo
    ? real.error
    : demoMode === "error"
      ? demoError(demoErrorKind)
      : null;

  const isStale = !isDemo ? real.isStale : demoMode === "stale";
  const canUseResult = !isDemo ? real.canUseResult : demoMode === "success" || demoMode === "noTasks";
  const validationError = !isDemo ? real.validationError : null;
  const lastClearedTranscript = !isDemo ? real.lastClearedTranscript : null;

  const onTranscriptChange = (value: string) => {
    if (isDemoRoute) {
      clearDemoTimer();
      setDemoDraftText(value);
      setDemoMode("draft");
      return;
    }
    if (isDemo) {
      clearDemoTimer();
      setDemoMode(null);
    }
    real.setTranscript(value);
  };
  const onLoadExample = () => {
    if (isDemoRoute) {
      clearDemoTimer();
      setDemoDraftText(EXAMPLE_TRANSCRIPT);
      setDemoMode("draft");
      return;
    }
    if (isDemo) {
      clearDemoTimer();
      setDemoMode(null);
    }
    real.loadExample();
  };
  const onClear = () => {
    if (isDemoRoute) {
      clearDemoTimer();
      setDemoDraftText("");
      setDemoMode("empty");
      return;
    }
    if (isDemo) {
      clearDemoTimer();
      setDemoMode(null);
    }
    real.clear();
  };
  const onUndoClear = () => {
    if (isDemoRoute) {
      clearDemoTimer();
      setDemoDraftText(DEMO_DRAFT);
      setDemoMode("draft");
      return;
    }
    if (isDemo) {
      clearDemoTimer();
      setDemoMode(null);
    }
    real.undoClear();
  };
  const onSubmit = () => {
    if (isDemo) {
      runDemoAnalyze();
      return;
    }
    void real.submit();
  };
  const onRetry = () => {
    if (isDemo) {
      runDemoAnalyze();
      return;
    }
    void real.submit();
  };

  return (
    <div className="flex min-h-dvh flex-col surface-paper">
      {isDemoRoute ? (
        <div className="demo-bar" role="region" aria-label="Демо-режим: переключение состояний">
          <div className="mx-auto w-full max-w-[var(--container-max)] px-5 sm:px-8 lg:px-10 demo-inner">
            <div className="demo-label">
              <span className="demo-badge">Демо-режим</span>
              <span className="demo-note">Прототип состояний интерфейса, без реальных AI-запросов</span>
            </div>
            <div className="demo-controls">
              <div className="demo-states" role="group" aria-label="Состояния прототипа">
                {DEMO_CHIPS.map((chip) => (
                  <button
                    key={chip.mode}
                    type="button"
                    className="demo-chip"
                    data-demo={chip.mode}
                    aria-pressed={demoMode === chip.mode}
                    onClick={() => pickDemo(chip.mode)}
                  >
                    {chip.label}
                  </button>
                ))}
              </div>
              <label className="demo-select-wrap" htmlFor="demo-error-kind">
                <span className="demo-select-label">Причина ошибки</span>
                <select
                  id="demo-error-kind"
                  className="demo-select"
                  disabled={demoMode !== "error"}
                  value={demoErrorKind}
                  onChange={(e) => setDemoErrorKind(e.target.value as DemoErrorKind)}
                >
                  {DEMO_ERROR_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </div>
        </div>
      ) : null}

      <header className="border-b border-default">
        <div className="mx-auto flex min-h-[84px] w-full max-w-[var(--container-max)] items-center justify-between gap-4 px-5 py-[18px] sm:px-8 lg:px-10">
          <Link href="/" className="inline-flex min-h-[44px] items-center gap-3 rounded-lg no-underline">
            <BrandMark className="h-10 w-10 shrink-0" />
            <span className="flex min-w-0 flex-col gap-[3px]">
              <span className="font-display text-[1.5rem] leading-none tracking-[-0.012em] text-text">
                MeetingBrief
              </span>
              <span className="font-mono text-[0.6875rem] leading-[1.25] tracking-[0.13em] text-text-2 uppercase">
                AI-итоги встреч
              </span>
            </span>
          </Link>
          <div className="flex items-center gap-4">
            <div className="hidden items-center gap-2 text-small text-muted sm:flex">
              <ShieldCheck className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
              <span>Без регистрации и аккаунта</span>
            </div>
            <a
              href={isDemoRoute ? "/" : "/demo"}
              className="inline-flex min-h-[36px] items-center rounded-md border border-default px-3 text-[13px] font-medium text-ink-soft transition-colors hover:border-strong hover:text-ink"
            >
              {isDemoRoute ? "Рабочий режим" : "Демо"}
            </a>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[var(--container-max)] flex-1 px-5 pb-12 pt-7 sm:px-8 lg:px-10 lg:pt-9">
        <div className="mb-6 lg:mb-8">
          <h1 className="max-w-[800px] text-balance heading text-ink sm:text-[40px] lg:text-[42px]">
            Из расшифровки - <span className="italic text-primary">ясный протокол</span> встречи.
          </h1>
          <p className="mt-2.5 max-w-[640px] text-body text-ink-soft sm:text-[15px]">
            Вставьте диалог или заметки. Сервис выделит главное по-человечески и покажет, на каких
            фразах основан каждый пункт для проверки.
          </p>
        </div>

        <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,0.94fr)_minmax(0,1.06fr)] lg:gap-7">
          <div className="lg:sticky lg:top-6 lg:self-start">
            <TranscriptPanel
              transcript={transcript}
              status={status}
              validationError={validationError}
              maxLength={maxTranscriptLength}
              canUndoClear={lastClearedTranscript !== null}
              onTranscriptChange={onTranscriptChange}
              onLoadExample={onLoadExample}
              onClear={onClear}
              onUndoClear={onUndoClear}
              onSubmit={onSubmit}
            />
          </div>

          <ResultPanel
            status={status}
            result={result}
            error={error}
            isStale={isStale}
            canUseResult={canUseResult}
            onRetry={onRetry}
          />
        </div>
      </main>

      <footer className="border-t border-default">
        <div className="mx-auto flex w-full max-w-[var(--container-max)] flex-col gap-1.5 px-5 py-5 text-small leading-relaxed text-muted sm:flex-row sm:items-center sm:justify-between sm:gap-6 sm:px-8 lg:px-10">
          <p>
            MeetingBrief не хранит текст: текст живёт только на этой странице и исчезает при
            перезагрузке.
          </p>
          <p className="sm:text-right">
            AI может ошибаться - сверяйте задачи с фрагментами текста.
          </p>
        </div>
      </footer>
    </div>
  );
}
