"use client";

import { useState } from "react";
import { Download } from "lucide-react";
import { Check, Copy } from "lucide-react";

import type { MeetingAnalysis } from "@/lib/shared/schemas";

import { downloadTextFile } from "../lib/download";
import {
  buildMarkdownFilename,
  formatMeetingAnalysisAsMarkdown,
  formatTasksAsMarkdown,
} from "../lib/markdown";

interface ResultActionsProps {
  result: MeetingAnalysis;
  canUseResult: boolean;
  isStale: boolean;
}

export function ResultActions({ result, canUseResult, isStale }: ResultActionsProps) {
  const [copiedItem, setCopiedItem] = useState<string | null>(null);
  const tasksMarkdown = formatTasksAsMarkdown(result.tasks);
  const fullMarkdown = formatMeetingAnalysisAsMarkdown(result);

  const handleDownload = () => {
    if (!canUseResult) return;
    downloadTextFile(buildMarkdownFilename(), fullMarkdown, "text/markdown;charset=utf-8");
  };

  const handleCopy = async (text: string, label: string) => {
    if (!canUseResult) return;

    try {
      await navigator.clipboard.writeText(text);
      setCopiedItem(label);

      // Снимаем выделение через 2 секунды
      setTimeout(() => setCopiedItem(null), 2000);
    } catch (err) {
      console.error("Failed to copy text: ", err);
    }
  };

  return (
    <div className="border-t border-default pt-5">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={handleDownload}
          disabled={!canUseResult}
          title={
            canUseResult
              ? "Скачать протокол в формате Markdown"
              : "Обновите анализ, чтобы скачать актуальный протокол"
          }
          className="inline-flex control-md items-center justify-center gap-1.5 rounded-lg border border-default surface px-3.5 text-body font-medium text-ink-soft transition-colors hover:border-primary/40 hover:text-primary disabled:cursor-not-allowed disabled:opacity-45 disabled:hover:border-default disabled:hover:text-ink-soft"
        >
          <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          Скачать .md
        </button>

        <div className="relative group">
          <button
            type="button"
            className="inline-flex control-md items-center justify-center gap-1.5 rounded-lg border border-default surface px-3.5 text-body font-medium text-ink-soft transition-colors hover:border-primary/40 hover:text-primary disabled:cursor-not-allowed disabled:opacity-45"
            disabled={!canUseResult}
          >
            <Copy className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            Копировать
            <svg className="w-4 h-4 ml-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="2"
                d="M19 9l-7 7-7-7"
              />
            </svg>
          </button>

          <div className="absolute right-0 mt-1 w-48 bg-white border border-default rounded-lg shadow-lg opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all duration-200 z-10">
            <div className="py-1">
              <button
                type="button"
                onClick={() => handleCopy(result.summary, "Резюме")}
                disabled={!canUseResult}
                className="w-full text-left px-4 py-2 text-sm text-body hover:bg-primary-soft hover:text-primary disabled:opacity-50"
              >
                <Check className="inline h-3 w-3 mr-2" aria-hidden="true" />
                Резюме
              </button>
              <button
                type="button"
                onClick={() => handleCopy(tasksMarkdown, "Задачи")}
                disabled={!canUseResult}
                className="w-full text-left px-4 py-2 text-sm text-body hover:bg-primary-soft hover:text-primary disabled:opacity-50"
              >
                <Check className="inline h-3 w-3 mr-2" aria-hidden="true" />
                Задачи
              </button>
              <button
                type="button"
                onClick={() => handleCopy(fullMarkdown, "Всё")}
                disabled={!canUseResult}
                className="w-full text-left px-4 py-2 text-sm text-body hover:bg-primary-soft hover:text-primary disabled:opacity-50"
              >
                <Check className="inline h-3 w-3 mr-2" aria-hidden="true" />
                Всё
              </button>
            </div>
          </div>
        </div>
      </div>

      {copiedItem && (
        <p className="mt-3 text-small text-primary">
          Содержимое &ldquo;{copiedItem}&rdquo; скопировано
        </p>
      )}

      {isStale && !copiedItem ? (
        <p className="mt-3 text-small text-warning">
          Копирование и экспорт недоступны, пока протокол не соответствует текущему тексту.
        </p>
      ) : null}
    </div>
  );
}
