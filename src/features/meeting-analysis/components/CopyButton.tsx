"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Copy } from "lucide-react";

import { cn } from "@/lib/shared/cn";

import { copyTextToClipboard } from "../lib/clipboard";

type CopyState = "idle" | "copied" | "error";

interface CopyButtonProps {
  text: string;
  label: string;
  disabled?: boolean;
}

export function CopyButton({ text, label, disabled = false }: CopyButtonProps) {
  const [state, setState] = useState<CopyState>("idle");
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const handleClick = async () => {
    if (disabled) return;

    const succeeded = await copyTextToClipboard(text);
    setState(succeeded ? "copied" : "error");

    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => setState("idle"), 2_200);
  };

  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={disabled}
      title={
        disabled
          ? "Обновите анализ, чтобы скопировать актуальный протокол"
          : `Скопировать в буфер обмена: ${label.toLowerCase()}`
      }
      className={cn(
        "inline-flex min-h-[42px] items-center gap-1.5 rounded-lg border border-line bg-surface px-3.5 text-[12.5px] font-medium text-ink-soft transition-colors hover:border-forest/40 hover:text-forest disabled:cursor-not-allowed disabled:opacity-45 disabled:hover:border-line disabled:hover:text-ink-soft",
        state === "copied" && "border-forest/35 bg-forest-tint text-forest",
        state === "error" && "border-brick-line bg-brick-soft text-brick",
      )}
    >
      {state === "copied" ? (
        <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      ) : (
        <Copy className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      )}
      <span aria-live="polite">
        {state === "copied" ? "Скопировано" : state === "error" ? "Не удалось скопировать" : label}
      </span>
    </button>
  );
}
