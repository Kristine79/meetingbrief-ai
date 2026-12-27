"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { CLIENT_ANALYZE_TIMEOUT_MS } from "@/lib/shared/constants";
import {
  apiErrorResponseSchema,
  meetingAnalysisSchema,
  type MeetingAnalysis,
} from "@/lib/shared/schemas";
import { validateTranscript } from "@/lib/shared/transcript";

import { EXAMPLE_TRANSCRIPT } from "../lib/example";

export type AnalysisStatus = "idle" | "loading" | "success" | "error";

export interface AnalysisError {
  code: string;
  message: string;
  requestId: string | null;
}

interface WorkspaceState {
  status: AnalysisStatus;
  transcript: string;
  result: MeetingAnalysis | null;
  /** Текст, который был фактически отправлен для текущего result. */
  submittedTranscript: string | null;
  error: AnalysisError | null;
  validationError: string | null;
}

const INITIAL_STATE: WorkspaceState = {
  status: "idle",
  transcript: "",
  result: null,
  submittedTranscript: null,
  error: null,
  validationError: null,
};

const CLIENT_MESSAGES = {
  genericServer: "Не удалось получить ответ сервера. Попробуйте повторить анализ.",
  invalidResponse: "Сервер вернул ответ в неожиданном формате. Попробуйте повторить анализ.",
  timeout: "Ответ занимает слишком много времени. Попробуйте повторить анализ.",
  network: "Не удалось связаться с сервером. Проверьте подключение к сети и повторите попытку.",
  tooLarge: "Текст встречи слишком большой для анализа. Сократите расшифровку и попробуйте снова.",
} as const;

function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === "AbortError";
}

/**
 * Состояние рабочего пространства и единственная точка запуска анализа.
 *
 * Защита от гонок: каждый запуск получает порядковый номер и собственный
 * AbortController. Ответ применяется только если номер всё ещё актуальный.
 * Повторный запуск во время загрузки заблокирован в UI, но даже программный
 * вызов отменит предыдущий запрос и проигнорирует его ответ.
 *
 * Текст расшифровки хранится только в памяти страницы: без localStorage,
 * sessionStorage, cookies и серверной истории. При ошибке текст сохраняется.
 */
export function useMeetingAnalysis(maxTranscriptLength: number) {
  const [state, setState] = useState<WorkspaceState>(INITIAL_STATE);
  const controllerRef = useRef<AbortController | null>(null);
  const requestSeqRef = useRef(0);

  useEffect(() => {
    return () => {
      // Размонтирование: отменяем запрос и делаем все будущие ответы неактуальными.
      requestSeqRef.current += 1;
      controllerRef.current?.abort();
      controllerRef.current = null;
    };
  }, []);

  const setTranscript = useCallback((value: string) => {
    setState((prev) => ({ ...prev, transcript: value, validationError: null }));
  }, []);

  const loadExample = useCallback(() => {
    setState((prev) => ({
      ...prev,
      transcript: EXAMPLE_TRANSCRIPT,
      validationError: null,
    }));
  }, []);

  const [lastClearedTranscript, setLastClearedTranscript] = useState<string | null>(null);
  const undoTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clear = useCallback(() => {
    requestSeqRef.current += 1;
    controllerRef.current?.abort();
    controllerRef.current = null;
    setState((prev) => {
      const hadText = prev.transcript.trim().length > 0;
      if (hadText) {
        setLastClearedTranscript(prev.transcript);
        if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
        undoTimerRef.current = setTimeout(() => setLastClearedTranscript(null), 8000);
      }
      return INITIAL_STATE;
    });
  }, []);

  const undoClear = useCallback(() => {
    if (undoTimerRef.current) { clearTimeout(undoTimerRef.current); undoTimerRef.current = null; }
    setLastClearedTranscript((prev) => {
      if (prev !== null) {
        setState((s) => ({ ...s, transcript: prev, validationError: null }));
      }
      return null;
    });
  }, []);

  const submit = useCallback(async () => {
    const validation = validateTranscript(state.transcript, maxTranscriptLength);
    if (!validation.ok) {
      // Клиентская проверка: заведомо пустой или слишком длинный текст
      // не отправляется на сервер. Текст и прежний успешный результат не теряются.
      setState((prev) => ({
        ...prev,
        validationError: validation.message,
        ...(prev.status === "error" ? { status: "idle" as const, error: null } : {}),
      }));
      return;
    }

    const transcript = validation.value;

    requestSeqRef.current += 1;
    const seq = requestSeqRef.current;
    controllerRef.current?.abort();

    const controller = new AbortController();
    controllerRef.current = controller;
    let timedOut = false;
    const timeoutId = window.setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, CLIENT_ANALYZE_TIMEOUT_MS);

    setState((prev) => ({
      ...prev,
      status: "loading",
      result: null,
      submittedTranscript: transcript,
      validationError: null,
      error: null,
    }));

    try {
      const response = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ transcript }),
        signal: controller.signal,
        cache: "no-store",
      });

      const rawText = await response.text();
      let parsedBody: unknown = null;
      if (rawText.length > 0) {
        try {
          parsedBody = JSON.parse(rawText) as unknown;
        } catch {
          parsedBody = null;
        }
      }

      if (seq !== requestSeqRef.current) return;

      if (!response.ok) {
        const parsedError = apiErrorResponseSchema.safeParse(parsedBody);
        const error: AnalysisError = parsedError.success
          ? {
              code: parsedError.data.error.code,
              message: parsedError.data.error.message,
              requestId: parsedError.data.requestId,
            }
          : {
              code: `HTTP_${response.status}`,
              message:
                response.status === 413 ? CLIENT_MESSAGES.tooLarge : CLIENT_MESSAGES.genericServer,
              requestId: null,
            };

        setState((prev) =>
          seq === requestSeqRef.current ? { ...prev, status: "error", result: null, error } : prev,
        );
        return;
      }

      const parsedSuccess = meetingAnalysisSchema.safeParse(parsedBody);
      if (!parsedSuccess.success) {
        setState((prev) =>
          seq === requestSeqRef.current
            ? {
                ...prev,
                status: "error",
                result: null,
                error: {
                  code: "INVALID_RESPONSE",
                  message: CLIENT_MESSAGES.invalidResponse,
                  requestId: null,
                },
              }
            : prev,
        );
        return;
      }

      setState((prev) =>
        seq === requestSeqRef.current
          ? { ...prev, status: "success", result: parsedSuccess.data, error: null }
          : prev,
      );
    } catch (error) {
      if (seq !== requestSeqRef.current) return;

      if (timedOut) {
        setState((prev) => ({
          ...prev,
          status: "error",
          result: null,
          error: { code: "CLIENT_TIMEOUT", message: CLIENT_MESSAGES.timeout, requestId: null },
        }));
        return;
      }

      // Отмена из-за clear()/размонтирования/нового запроса — не ошибка для пользователя.
      if (controller.signal.aborted || isAbortError(error)) return;

      setState((prev) => ({
        ...prev,
        status: "error",
        result: null,
        error: { code: "NETWORK_ERROR", message: CLIENT_MESSAGES.network, requestId: null },
      }));
    } finally {
      window.clearTimeout(timeoutId);
      if (controllerRef.current === controller) {
        controllerRef.current = null;
      }
    }
  }, [maxTranscriptLength, state.transcript]);

  const isStale =
    state.status === "success" &&
    state.result !== null &&
    state.submittedTranscript !== null &&
    state.transcript.trim() !== state.submittedTranscript;

  const canUseResult = state.status === "success" && state.result !== null && !isStale;

  return {
    ...state,
    isStale,
    canUseResult,
    lastClearedTranscript,
    setTranscript,
    loadExample,
    clear,
    undoClear,
    submit,
  };
}
