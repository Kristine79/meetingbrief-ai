"use client";

import { useState, type KeyboardEvent } from "react";
import { ChevronDown } from "lucide-react";

import { cn } from "@/lib/shared/cn";
import { formatCharacterCount } from "@/lib/shared/transcript";

interface FaqSectionProps {
  maxTranscriptLength: number;
}

interface FaqItem {
  id: string;
  question: string;
  answer: string;
}

function buildFaqItems(maxTranscriptLength: number): FaqItem[] {
  return [
    {
      id: "languages",
      question: "На каких языках работает сервис?",
      answer:
        "Сервис рассчитан на русский язык и смешанные расшифровки — русский текст с английскими терминами, названиями и именами. Работу на других языках мы не проверяли, поэтому качество результата для них не гарантируется.",
    },
    {
      id: "length",
      question: "Сколько символов можно вставить в расшифровку?",
      answer: `До ${formatCharacterCount(maxTranscriptLength)} символов (ограничение задаётся параметром MAX_TRANSCRIPT_LENGTH). Если текст длиннее, сервис попросит его сократить и не отправит запрос на анализ.`,
    },
    {
      id: "files",
      question: "Можно ли загрузить аудио, видео или файл?",
      answer:
        "Нет. Сервис работает только с текстом: расшифровку, заметки или тезисы нужно вставить в поле вручную. Загрузки аудио, видео и файлов нет.",
    },
    {
      id: "decisions",
      question: "Почему в протоколе нет отдельного списка решений?",
      answer:
        "Текущая схема анализа выделяет только краткое резюме и задачи. Принятые решения отдельным списком не извлекаются, а итоги встречи попадают в краткое резюме. В экспортируемых файлах раздел «Принятые решения» и лист «Решения» содержат пояснение об этом — сервис не выдумывает решения.",
    },
    {
      id: "empty-fields",
      question: "Что будет, если ответственный или срок не прозвучали?",
      answer:
        "Сервис не придумывает данные: такое поле остаётся пустым с пометкой «Не указан». Ответственного и срок можно указать вручную в карточке задачи — тогда появится пометка «Уточнено вручную», а исходное значение AI сохранится и его можно вернуть.",
    },
    {
      id: "privacy",
      question: "Куда попадает текст встречи и хранит ли его сервис?",
      answer:
        "При запуске анализа текст передаётся внешнему AI-провайдеру. MeetingBrief не сохраняет текст встречи и историю анализов, не использует браузерное хранилище (localStorage, sessionStorage, cookies). В Upstash хранятся только счётчики лимитов и бюджета, без текста. Условия хранения на стороне AI-провайдера MeetingBrief не контролирует, поэтому не вставляйте конфиденциальные данные без разрешения.",
    },
    {
      id: "formats",
      question: "В каких форматах можно скачать протокол?",
      answer:
        "Доступны четыре формата: Word (.docx) — редактируемый протокол, PDF (.pdf) — готовый отчёт, Excel (.xlsx) — реестр поручений и Markdown (.md) — текст с разметкой. Ручные уточнения ответственного и срока попадают во все форматы, а файлы собираются прямо в браузере.",
    },
    {
      id: "ai-unavailable",
      question: "Что делать, если AI-сервис недоступен или анализ не удался?",
      answer:
        "Текст остаётся в поле ввода — заново вводить его не нужно. Можно нажать «Повторить анализ» позже или открыть демо-режим (/demo) и посмотреть прототип протокола без AI-запросов. Время восстановления сервиса не гарантируется; не отправляйте запросы повторно в больших количествах.",
    },
  ];
}

/**
 * Статический FAQ внизу главной страницы. Все вопросы закрыты по умолчанию,
 * несколько ответов можно открыть одновременно. Кнопки нативные (Enter/Space),
 * дополнительно поддерживаются стрелки, Home и End.
 */
export function FaqSection({ maxTranscriptLength }: FaqSectionProps) {
  const items = buildFaqItems(maxTranscriptLength);
  const [openIds, setOpenIds] = useState<ReadonlySet<string>>(() => new Set());

  const toggle = (id: string) => {
    setOpenIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    const section = event.currentTarget.closest("section");
    if (!section) return;
    const triggers = Array.from(section.querySelectorAll<HTMLButtonElement>("[data-faq-trigger]"));
    const currentIndex = triggers.indexOf(event.currentTarget);
    if (currentIndex === -1 || triggers.length === 0) return;

    let nextIndex = currentIndex;
    if (event.key === "ArrowDown") nextIndex = (currentIndex + 1) % triggers.length;
    else if (event.key === "ArrowUp")
      nextIndex = (currentIndex - 1 + triggers.length) % triggers.length;
    else if (event.key === "Home") nextIndex = 0;
    else if (event.key === "End") nextIndex = triggers.length - 1;
    else return;

    event.preventDefault();
    triggers[nextIndex]?.focus();
  };

  return (
    <section aria-labelledby="faq-heading" className="mt-12 max-w-[840px] sm:mt-14 lg:mt-16">
      <div className="border-b border-default pb-4">
        <p className="eyebrow">FAQ</p>
        <h2 id="faq-heading" className="mt-1.5 heading text-[26px] text-text sm:text-[28px]">
          Часто задаваемые вопросы
        </h2>
      </div>

      <div>
        {items.map((item) => {
          const open = openIds.has(item.id);
          const triggerId = `faq-trigger-${item.id}`;
          const panelId = `faq-panel-${item.id}`;
          return (
            <div key={item.id} className="border-b border-default">
              <h3 className="m-0">
                <button
                  id={triggerId}
                  type="button"
                  data-faq-trigger
                  aria-expanded={open}
                  aria-controls={panelId}
                  onClick={() => toggle(item.id)}
                  onKeyDown={handleKeyDown}
                  className="flex min-h-[44px] w-full items-center justify-between gap-4 rounded-sm px-0 py-3.5 text-left transition-colors hover:text-primary focus-visible:outline-offset-[-2px] sm:py-4 lg:py-[17px]"
                >
                  <span className="min-w-0 text-[15px] font-medium leading-[1.5] text-text sm:text-[16px]">
                    {item.question}
                  </span>
                  <ChevronDown
                    className={cn(
                      "h-[18px] w-[18px] shrink-0 text-text-muted transition-transform duration-[180ms] ease-out motion-reduce:transition-none",
                      open && "rotate-180",
                    )}
                    aria-hidden="true"
                  />
                </button>
              </h3>

              <div
                id={panelId}
                role="region"
                aria-labelledby={triggerId}
                aria-hidden={!open}
                inert={!open}
                className={cn(
                  "grid transition-[grid-template-rows] duration-[180ms] ease-out motion-reduce:transition-none",
                  open ? "grid-rows-[1fr]" : "grid-rows-[0fr]",
                )}
              >
                <div className="overflow-hidden">
                  <p className="max-w-[760px] pb-3.5 pr-7 text-[14px] leading-[1.7] text-text-2 sm:pb-4 lg:pb-[17px]">
                    {item.answer}
                  </p>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
