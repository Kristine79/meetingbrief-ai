import Link from "next/link";
import { ArrowUpRight } from "lucide-react";

import { formatCharacterCount } from "@/lib/shared/transcript";

interface OnboardingProps {
  maxTranscriptLength: number;
  /** Ссылка на /demo показывается только в рабочем режиме. */
  showDemoLink: boolean;
}

/**
 * Компактный онбординг: три коротких шага без модалок и отдельных экранов.
 * Не заменяет рабочий интерфейс и не запускает анализ автоматически.
 */
export function Onboarding({ maxTranscriptLength, showDemoLink }: OnboardingProps) {
  const steps = [
    {
      title: "Вставьте текст встречи",
      text: `Расшифровка, заметки или тезисы — до ${formatCharacterCount(maxTranscriptLength)} символов. Без аудио, видео и файлов.`,
    },
    {
      title: "Запустите AI-анализ",
      text: "Сервис выделит главное и задачи, а каждую формулировку сверит с текстом встречи.",
    },
    {
      title: "Проверьте и скачайте протокол",
      text: "Сверьте цитаты, при необходимости уточните ответственного или срок и скачайте Word, PDF, Excel или Markdown.",
    },
  ];

  return (
    <section
      aria-labelledby="onboarding-heading"
      className="mt-5 rounded-xl border border-default surface px-4 py-3.5 sm:px-5 sm:py-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <h2 id="onboarding-heading" className="eyebrow">
          Как это работает
        </h2>
        {showDemoLink ? (
          <Link
            href="/demo"
            className="inline-flex min-h-[32px] items-center gap-1 rounded-md text-small font-medium text-primary underline-offset-4 transition-colors hover:text-primary-active hover:underline"
          >
            Попробовать демо
            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        ) : null}
      </div>

      <ol className="mt-2.5 grid grid-cols-1 gap-x-6 gap-y-2.5 md:grid-cols-3 md:gap-x-5">
        {steps.map((step, index) => (
          <li key={step.title} className="flex min-w-0 items-start gap-2.5">
            <span
              className="mt-[3px] shrink-0 font-mono text-[11px] font-medium leading-none tracking-[0.1em] text-primary"
              aria-hidden="true"
            >
              {String(index + 1).padStart(2, "0")}
            </span>
            <div className="min-w-0">
              <p className="text-[14px] font-semibold leading-snug text-text">{step.title}</p>
              <p className="mt-0.5 text-[13px] leading-[1.5] text-text-muted">{step.text}</p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
