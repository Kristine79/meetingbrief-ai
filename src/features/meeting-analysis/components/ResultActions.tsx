"use client";

import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown, Copy } from "lucide-react";

import type { MeetingAnalysis } from "@/lib/shared/schemas";

import { copyTextToClipboard } from "../lib/clipboard";
import { downloadBlob } from "../lib/download";
import { createExportFile, type ExportFormat } from "../lib/export/export-file";
import { formatProtocolAsMarkdown, formatTasksAsMarkdown } from "../lib/markdown";
import { buildMeetingProtocol, type TaskOverrides } from "../lib/protocol";
import { ExportMenu } from "./ExportMenu";

interface ResultActionsProps {
  result: MeetingAnalysis;
  overrides: TaskOverrides;
  canUseResult: boolean;
  isStale: boolean;
}

interface ExportStatus {
  kind: "success" | "error";
  message: string;
}

type CopyTarget = "summary" | "tasks" | "all";

const COPY_LABELS: Record<CopyTarget, string> = {
  summary: "Резюме",
  tasks: "Задачи",
  all: "Всё",
};

export function ResultActions({ result, overrides, canUseResult, isStale }: ResultActionsProps) {
  const [copiedItem, setCopiedItem] = useState<string | null>(null);
  const [copyError, setCopyError] = useState(false);
  const [busyFormat, setBusyFormat] = useState<ExportFormat | null>(null);
  const [exportStatus, setExportStatus] = useState<ExportStatus | null>(null);
  const busyRef = useRef(false);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  const handleExport = async (format: ExportFormat) => {
    if (!canUseResult || busyRef.current) return;

    busyRef.current = true;
    setBusyFormat(format);
    setExportStatus(null);
    setCopyError(false);

    const generatedAt = new Date();
    try {
      // Единый источник для всех форматов: исходный AI-результат + ручные уточнения.
      const protocol = buildMeetingProtocol(result, overrides, generatedAt);
      const file = await createExportFile(format, protocol, generatedAt);
      downloadBlob(file.filename, file.blob);
      setExportStatus({
        kind: "success",
        message: `Файл ${file.filename} скачан.`,
      });
    } catch {
      setExportStatus({
        kind: "error",
        message: "Не удалось сформировать файл. Попробуйте ещё раз.",
      });
    } finally {
      busyRef.current = false;
      setBusyFormat(null);
    }
  };

  const handleCopy = async (target: CopyTarget) => {
    if (!canUseResult) return;

    const protocol = buildMeetingProtocol(result, overrides, new Date());
    const text =
      target === "summary"
        ? protocol.summary
        : target === "tasks"
          ? formatTasksAsMarkdown(protocol.tasks)
          : formatProtocolAsMarkdown(protocol);
    const label = COPY_LABELS[target];

    const succeeded = await copyTextToClipboard(text);
    if (!succeeded) {
      setCopyError(true);
      setCopiedItem(null);
      return;
    }

    setCopyError(false);
    setCopiedItem(label);
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    copyTimerRef.current = setTimeout(() => {
      setCopiedItem(null);
      copyTimerRef.current = null;
    }, 2000);
  };

  return (
    <div className="border-t border-default pt-5">
      <div className="flex flex-wrap items-center gap-2">
        <ExportMenu
          disabled={!canUseResult}
          busyFormat={busyFormat}
          disabledTitle={
            isStale
              ? "Обновите анализ, чтобы скачать актуальный протокол"
              : "Сначала составьте протокол"
          }
          onSelect={(format) => {
            void handleExport(format);
          }}
        />

        <div className="group relative" onKeyDown={(event) => { if (event.key === "Escape") { const active = document.activeElement; if (active instanceof HTMLElement && event.currentTarget.contains(active)) { active.blur(); event.currentTarget.querySelector<HTMLButtonElement>("button")?.focus(); } } }}>
          <button
            type="button"
            className="inline-flex control-md items-center justify-center gap-1.5 rounded-lg border border-default surface px-3.5 text-body font-medium text-ink-soft transition-colors hover:border-primary/40 hover:text-primary disabled:cursor-not-allowed disabled:opacity-45"
            disabled={!canUseResult}
          >
            <Copy className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            Копировать
            <ChevronDown className="ml-1 h-4 w-4" aria-hidden="true" />
          </button>

          <div className="invisible absolute left-0 z-10 mt-1 w-48 max-w-[calc(100vw-2rem)] rounded-lg border border-default bg-white opacity-0 shadow-lg transition-all duration-200 group-hover:visible group-hover:opacity-100 group-focus-within:visible group-focus-within:opacity-100 sm:left-auto sm:right-0">
            <div className="py-1">
              {(Object.keys(COPY_LABELS) as CopyTarget[]).map((target) => (
                <button
                  key={target}
                  type="button"
                  onClick={() => {
                    void handleCopy(target);
                  }}
                  disabled={!canUseResult}
                  className="w-full px-4 py-2 text-left text-sm text-body hover:bg-primary-soft hover:text-primary disabled:opacity-50"
                >
                  <Check className="mr-2 inline h-3 w-3" aria-hidden="true" />
                  {COPY_LABELS[target]}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {exportStatus ? (
        <p
          role={exportStatus.kind === "error" ? "alert" : "status"}
          className={
            exportStatus.kind === "error"
              ? "mt-3 text-small text-error"
              : "mt-3 text-small text-primary"
          }
        >
          {exportStatus.message}
        </p>
      ) : null}

      {copiedItem ? (
        <p role="status" className="mt-3 text-small text-primary">
          Содержимое &ldquo;{copiedItem}&rdquo; скопировано
        </p>
      ) : null}

      {copyError ? (
        <p role="alert" className="mt-3 text-small text-error">
          Не удалось скопировать. Выделите текст вручную.
        </p>
      ) : null}

      {isStale ? (
        <p className="mt-3 text-small text-warning">
          Копирование и экспорт недоступны, пока протокол не соответствует текущему тексту.
        </p>
      ) : null}
    </div>
  );
}
