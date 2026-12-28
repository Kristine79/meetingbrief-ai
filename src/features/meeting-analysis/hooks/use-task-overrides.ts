"use client";

import { useCallback, useState } from "react";

import { MAX_ASSIGNEE_LENGTH, MAX_DEADLINE_LENGTH } from "@/lib/shared/constants";
import type { MeetingAnalysis } from "@/lib/shared/schemas";
import { normalizeWhitespace } from "@/lib/shared/text";

import type { TaskOverride, TaskOverrideField, TaskOverrides } from "../lib/protocol";

interface OverrideStore {
  result: MeetingAnalysis | null;
  overrides: TaskOverrides;
}

const EMPTY_OVERRIDES: TaskOverrides = {};

const FIELD_LIMITS: Record<TaskOverrideField, number> = {
  assignee: MAX_ASSIGNEE_LENGTH,
  deadline: MAX_DEADLINE_LENGTH,
};

/** Нормализует ручной ввод так же, как протокол: Unicode NFC, одиночные пробелы, без краевых. */
export function normalizeOverrideInput(value: string): string {
  return normalizeWhitespace(value);
}

/**
 * Ручные уточнения ответственного и срока.
 *
 * Оригинальный MeetingAnalysis не изменяется: overrides хранятся отдельно и
 * привязаны к конкретному результату анализа. При новом результате (или когда
 * результат очищается/перезапускается) уточнения сбрасываются и не переносятся
 * в следующий анализ. Пустое значение не сохраняется; значение, совпадающее с
 * исходным, снимает пометку ручного уточнения.
 */
export function useTaskOverrides(result: MeetingAnalysis | null) {
  const [store, setStore] = useState<OverrideStore>({
    result: null,
    overrides: EMPTY_OVERRIDES,
  });

  // Когда результат меняется (новый анализ, загрузка, очистка), старые overrides
  // забываются прямо во время рендера — до отрисовки дочерних компонентов.
  if (store.result !== result) {
    setStore({ result, overrides: EMPTY_OVERRIDES });
  }

  const overrides = store.result === result ? store.overrides : EMPTY_OVERRIDES;

  const setOverride = useCallback(
    (taskId: string, field: TaskOverrideField, rawValue: string) => {
      if (!result) return;
      const task = result.tasks.find((item) => item.id === taskId);
      if (!task) return;

      const value = normalizeOverrideInput(rawValue).slice(0, FIELD_LIMITS[field]);
      if (!value) return;

      setStore((prev) => {
        const base = prev.result === result ? prev.overrides : EMPTY_OVERRIDES;
        const nextTask: TaskOverride = { ...(base[taskId] ?? {}) };
        if (value === task[field]) {
          delete nextTask[field];
        } else {
          nextTask[field] = value;
        }

        const next: TaskOverrides = { ...base };
        if (Object.keys(nextTask).length === 0) {
          delete next[taskId];
        } else {
          next[taskId] = nextTask;
        }
        return { result, overrides: next };
      });
    },
    [result],
  );

  const resetOverride = useCallback(
    (taskId: string, field: TaskOverrideField) => {
      setStore((prev) => {
        const base = prev.result === result ? prev.overrides : EMPTY_OVERRIDES;
        const existing = base[taskId];
        if (!existing || existing[field] === undefined) {
          return prev.result === result ? prev : { result, overrides: base };
        }

        const nextTask: TaskOverride = { ...existing };
        delete nextTask[field];
        const next: TaskOverrides = { ...base };
        if (Object.keys(nextTask).length === 0) {
          delete next[taskId];
        } else {
          next[taskId] = nextTask;
        }
        return { result, overrides: next };
      });
    },
    [result],
  );

  return { overrides, setOverride, resetOverride };
}
