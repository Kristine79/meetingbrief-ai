"use client";

import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import {
  ChevronDown,
  Download,
  FileDown,
  FilePenLine,
  FileSpreadsheet,
  FileText,
  LoaderCircle,
  type LucideIcon,
} from "lucide-react";

import { cn } from "@/lib/shared/cn";

import type { ExportFormat } from "../lib/export/export-file";

interface ExportOption {
  format: ExportFormat;
  title: string;
  description: string;
  icon: LucideIcon;
}

export const EXPORT_OPTIONS: readonly ExportOption[] = [
  {
    format: "docx",
    title: "Word",
    description: ".docx · Редактируемый протокол",
    icon: FilePenLine,
  },
  {
    format: "pdf",
    title: "PDF",
    description: ".pdf · Готовый отчёт",
    icon: FileDown,
  },
  {
    format: "xlsx",
    title: "Excel",
    description: ".xlsx · Реестр поручений",
    icon: FileSpreadsheet,
  },
  {
    format: "md",
    title: "Markdown",
    description: ".md · Текст с разметкой",
    icon: FileText,
  },
];

const TRIGGER_ID = "export-menu-trigger";
const MENU_ID = "export-menu";
const MENU_WIDTH = 270;
const MENU_ESTIMATED_HEIGHT = 248;
const VIEWPORT_GAP = 8;
const TRIGGER_GAP = 6;

interface ExportMenuProps {
  /** Результат устарел или отсутствует — экспорт недоступен. */
  disabled: boolean;
  /** Формат, который сейчас формируется (защита от повторного запуска). */
  busyFormat: ExportFormat | null;
  disabledTitle: string;
  onSelect: (format: ExportFormat) => void;
}

interface MenuPosition {
  top: number;
  left: number;
  width: number;
}

/**
 * Меню экспорта протокола: Word, PDF, Excel, Markdown.
 *
 * Рендерится через portal в body с position: fixed, поэтому не обрезается
 * родителями с transform/animation и не выходит за пределы viewport.
 * Закрывается по Escape, клику вне меню и выбору пункта; при scroll/resize
 * следует за кнопкой-триггером. Фокус возвращается на кнопку-триггер.
 */
export function ExportMenu({ disabled, busyFormat, disabledTitle, onSelect }: ExportMenuProps) {
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState<MenuPosition | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const busy = busyFormat !== null;

  const computePosition = useCallback((menuHeight: number): MenuPosition | null => {
    const trigger = triggerRef.current;
    if (!trigger) return null;

    const rect = trigger.getBoundingClientRect();
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;
    const menuWidth = Math.min(MENU_WIDTH, viewportWidth - VIEWPORT_GAP * 2);
    const maxLeft = Math.max(VIEWPORT_GAP, viewportWidth - menuWidth - VIEWPORT_GAP);
    const left = Math.min(Math.max(VIEWPORT_GAP, rect.right - menuWidth), maxLeft);

    const height = Math.min(menuHeight, Math.max(120, viewportHeight - VIEWPORT_GAP * 2));
    const spaceBelow = viewportHeight - rect.bottom - TRIGGER_GAP - VIEWPORT_GAP;
    const spaceAbove = rect.top - TRIGGER_GAP - VIEWPORT_GAP;

    let top: number;
    if (spaceBelow >= height || spaceBelow >= spaceAbove) {
      top = rect.bottom + TRIGGER_GAP;
      if (top + height > viewportHeight - VIEWPORT_GAP) {
        top = viewportHeight - VIEWPORT_GAP - height;
      }
    } else {
      top = rect.top - TRIGGER_GAP - height;
    }

    return {
      top: Math.max(VIEWPORT_GAP, top),
      left,
      width: menuWidth,
    };
  }, []);

  const closeMenu = useCallback((returnFocus: "always" | "if-inside" | "never") => {
    const active = document.activeElement;
    const hadFocusInside = active instanceof Node && (menuRef.current?.contains(active) ?? false);
    setOpen(false);
    if (returnFocus === "always" || (returnFocus === "if-inside" && hadFocusInside)) {
      window.requestAnimationFrame(() => triggerRef.current?.focus());
    }
  }, []);

  const openMenu = useCallback(() => {
    if (disabled || busy || open) return;
    setPosition(computePosition(MENU_ESTIMATED_HEIGHT));
    setOpen(true);
  }, [busy, computePosition, disabled, open]);

  // Уточняем позицию по фактической высоте меню и ставим фокус на первый пункт.
  useEffect(() => {
    if (!open) return;
    const menu = menuRef.current;
    if (menu) {
      const refined = computePosition(menu.offsetHeight);
      if (refined) setPosition(refined);
    }
    const frame = window.requestAnimationFrame(() => {
      itemRefs.current[0]?.focus();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [computePosition, open]);

  // Закрытие по клику вне меню; при прокрутке/ресайзе меню следует за кнопкой
  // и закрывается, только если кнопка ушла за пределы viewport.
  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (menuRef.current?.contains(target) || triggerRef.current?.contains(target)) return;
      closeMenu("never");
    };

    const handleViewportChange = () => {
      const trigger = triggerRef.current;
      if (!trigger) return;
      const rect = trigger.getBoundingClientRect();
      const outside =
        rect.bottom <= 0 ||
        rect.top >= window.innerHeight ||
        rect.right <= 0 ||
        rect.left >= window.innerWidth;
      if (outside) {
        closeMenu("if-inside");
        return;
      }
      const refined = computePosition(menuRef.current?.offsetHeight ?? MENU_ESTIMATED_HEIGHT);
      if (refined) {
        setPosition((prev) =>
          prev && prev.top === refined.top && prev.left === refined.left ? prev : refined,
        );
      }
    };

    const handleScroll = (event: Event) => {
      const target = event.target;
      // Прокрутка внутри самого меню не должна его двигать или закрывать.
      if (target instanceof Node && menuRef.current?.contains(target)) return;
      handleViewportChange();
    };

    document.addEventListener("pointerdown", handlePointerDown, true);
    window.addEventListener("scroll", handleScroll, true);
    window.addEventListener("resize", handleViewportChange);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown, true);
      window.removeEventListener("scroll", handleScroll, true);
      window.removeEventListener("resize", handleViewportChange);
    };
  }, [closeMenu, computePosition, open]);

  const handleSelect = (format: ExportFormat) => {
    if (disabled || busy) return;
    closeMenu("always");
    onSelect(format);
  };

  const handleMenuKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const items = itemRefs.current.filter((item): item is HTMLButtonElement => item !== null);
    if (items.length === 0) return;

    const active = document.activeElement;
    const currentIndex = items.findIndex((item) => item === active);
    let nextIndex: number | null = null;

    switch (event.key) {
      case "ArrowDown":
        nextIndex = currentIndex < 0 ? 0 : (currentIndex + 1) % items.length;
        break;
      case "ArrowUp":
        nextIndex = currentIndex <= 0 ? items.length - 1 : currentIndex - 1;
        break;
      case "Home":
        nextIndex = 0;
        break;
      case "End":
        nextIndex = items.length - 1;
        break;
      case "Escape":
        event.preventDefault();
        event.stopPropagation();
        closeMenu("always");
        return;
      case "Tab":
        event.preventDefault();
        closeMenu("always");
        return;
      default:
        return;
    }

    event.preventDefault();
    if (nextIndex !== null) items[nextIndex]?.focus();
  };

  const unavailable = disabled || busy;

  return (
    <>
      <button
        ref={triggerRef}
        id={TRIGGER_ID}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? MENU_ID : undefined}
        aria-busy={busy || undefined}
        aria-disabled={busy || undefined}
        disabled={disabled}
        title={disabled ? disabledTitle : "Экспортировать протокол в файл"}
        onClick={() => {
          if (open) closeMenu("never");
          else openMenu();
        }}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" && !open) {
            event.preventDefault();
            openMenu();
          }
        }}
        className={cn(
          "inline-flex control-md items-center justify-center gap-1.5 rounded-lg border border-default surface px-3.5 text-body font-medium text-ink-soft transition-colors",
          "hover:border-primary/40 hover:text-primary disabled:cursor-not-allowed disabled:opacity-45 disabled:hover:border-default disabled:hover:text-ink-soft",
          busy && "cursor-progress",
        )}
      >
        {busy ? (
          <LoaderCircle
            className="h-3.5 w-3.5 shrink-0 animate-spin motion-reduce:animate-none"
            aria-hidden="true"
          />
        ) : (
          <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        )}
        {busy ? "Экспорт…" : "Экспорт"}
        {busy ? null : (
          <ChevronDown
            className={cn(
              "h-4 w-4 shrink-0 transition-transform duration-150 ease-out motion-reduce:transition-none",
              open && "rotate-180",
            )}
            aria-hidden="true"
          />
        )}
      </button>

      {open && position && typeof document !== "undefined"
        ? createPortal(
            <div
              ref={menuRef}
              id={MENU_ID}
              role="menu"
              aria-label="Экспорт протокола"
              aria-busy={busy || undefined}
              onKeyDown={handleMenuKeyDown}
              style={{
                position: "fixed",
                top: position.top,
                left: position.left,
                width: position.width,
                maxHeight: "calc(100dvh - 16px)",
              }}
              className="z-[60] overflow-y-auto rounded-[12px] border border-default bg-surface p-[6px] shadow-[0_20px_44px_-18px_rgba(30,37,33,0.38)] animate-fade"
            >
              {EXPORT_OPTIONS.map((option, index) => {
                const Icon = option.icon;
                return (
                  <button
                    key={option.format}
                    ref={(element) => {
                      itemRefs.current[index] = element;
                    }}
                    type="button"
                    role="menuitem"
                    tabIndex={-1}
                    aria-disabled={unavailable || undefined}
                    onClick={() => handleSelect(option.format)}
                    className="flex w-full items-start gap-3 rounded-lg px-3 py-[10px] text-left transition-colors hover:bg-primary-soft focus-visible:bg-primary-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/45"
                  >
                    <span
                      className="mt-px flex h-5 w-5 shrink-0 items-center justify-center text-primary"
                      aria-hidden="true"
                    >
                      <Icon className="h-[18px] w-[18px]" />
                    </span>
                    <span className="min-w-0">
                      <span className="block text-[14px] font-semibold leading-[1.35] text-text">
                        {option.title}
                      </span>
                      <span className="mt-0.5 block text-[12px] leading-[1.35] text-text-muted">
                        {option.description}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
