import { LLMError } from "./errors";
import type { EnvRecord } from "./config";
import type { GenerateOptions, LLMProvider, StructuredGenerationInput } from "./provider";

const MOCK_MARKER_REGEX = /\[MOCK:[A-Z_]+\]/g;
const SLOW_DELAY_MS = 900;

const failOnceSeen = new Set<string>();

function stripMockMarkers(transcript: string): string {
  return transcript
    .replace(MOCK_MARKER_REGEX, " ")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function controlExampleOutput() {
  return {
    summary: "Команда договорилась выпустить первую версию в пятницу.",
    tasks: [
      {
        title: "Подготовить макет",
        assignee: "Аня",
        assigneeEvidence: "Аня подготовит макет",
        deadline: null,
        deadlineEvidence: null,
        evidence: "Аня подготовит макет",
      },
      {
        title: "Проверить форму",
        assignee: "Борис",
        assigneeEvidence: "Борис проверит форму",
        deadline: null,
        deadlineEvidence: null,
        evidence: "Борис проверит форму",
      },
    ],
  };
}

function productExampleOutput() {
  return {
    summary:
      "Команда готовит демо личного кабинета на следующий четверг: Мария подготовит финальный макет до вторника, Елена напишет текст завтра и сверстает главную страницу, Игорь подключит тестовый платёжный модуль к пятнице.",
    tasks: [
      {
        title: "Подготовить финальный макет главной страницы",
        assignee: "Мария",
        assigneeEvidence: "Мария: Да, подготовлю финальный макет до вторника.",
        deadline: "до вторника",
        deadlineEvidence: "Мария: Да, подготовлю финальный макет до вторника.",
        evidence: "Мария: Да, подготовлю финальный макет до вторника.",
      },
      {
        title: "Написать текст для главной страницы",
        assignee: "Елена",
        assigneeEvidence: "Елена: Тогда я напишу текст для главной страницы. Сделаю это завтра.",
        deadline: "завтра",
        deadlineEvidence: "Елена: Тогда я напишу текст для главной страницы. Сделаю это завтра.",
        evidence: "Елена: Тогда я напишу текст для главной страницы. Сделаю это завтра.",
      },
      {
        title: "Сверстать главную страницу",
        assignee: "Елена",
        assigneeEvidence: "Игорь: Нет, верстку забирает Елена.",
        deadline: null,
        deadlineEvidence: null,
        evidence: "Игорь: Нет, верстку забирает Елена.",
      },
      {
        title: "Подключить тестовый платёжный модуль",
        assignee: "Игорь",
        assigneeEvidence:
          "Игорь: Нет, верстку забирает Елена. Я подключаю оплату. Подключу тестовый платёжный модуль к пятнице.",
        deadline: "к пятнице",
        deadlineEvidence: "Подключу тестовый платёжный модуль к пятнице.",
        evidence:
          "Игорь: Нет, верстку забирает Елена. Я подключаю оплату. Подключу тестовый платёжный модуль к пятнице.",
      },
    ],
  };
}

function noTasksOutput() {
  return {
    summary:
      "Участники обсудили текущие вопросы и планы, но конкретных поручений не зафиксировали.",
    tasks: [],
  };
}

function wait(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new LLMError("timeout"));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new LLMError("timeout"));
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

/**
 * Mock включается только при ENABLE_MOCK_LLM=true и NODE_ENV=development|test.
 * В production он недоступен, даже если переменная случайно выставлена.
 */
export function isMockLLMEnabled(env: EnvRecord): boolean {
  return (
    env.ENABLE_MOCK_LLM === "true" && (env.NODE_ENV === "development" || env.NODE_ENV === "test")
  );
}

export function createTestMockProvider(): LLMProvider {
  return {
    id: "mock",
    model: "test-mock",

    async generateStructured(
      input: StructuredGenerationInput,
      options: GenerateOptions = {},
    ): Promise<string> {
      const markers = new Set(input.userPrompt.match(MOCK_MARKER_REGEX) ?? []);
      const cleanTranscript = stripMockMarkers(input.userPrompt);

      if (markers.has("[MOCK:SLOW]")) {
        await wait(SLOW_DELAY_MS, options.signal);
      }

      if (markers.has("[MOCK:ERROR]")) {
        throw new LLMError("unavailable", { providerStatus: 503 });
      }

      if (markers.has("[MOCK:FAIL_ONCE]")) {
        const key = cleanTranscript;
        if (!failOnceSeen.has(key)) {
          failOnceSeen.add(key);
          throw new LLMError("unavailable", { providerStatus: 503 });
        }
      }

      if (markers.has("[MOCK:NO_TASKS]")) {
        return JSON.stringify(noTasksOutput());
      }

      const isControlExample =
        cleanTranscript.includes("Договорились выпустить первую версию в пятницу.") &&
        cleanTranscript.includes("Аня подготовит макет") &&
        cleanTranscript.includes("Борис проверит форму.");

      if (isControlExample) {
        return JSON.stringify(controlExampleOutput());
      }

      const isProductExample =
        cleanTranscript.includes("Мария: Да, подготовлю финальный макет до вторника.") &&
        cleanTranscript.includes(
          "Елена: Тогда я напишу текст для главной страницы. Сделаю это завтра.",
        ) &&
        cleanTranscript.includes("Подключу тестовый платёжный модуль к пятнице.");

      if (isProductExample) {
        return JSON.stringify(productExampleOutput());
      }

      return JSON.stringify({
        summary: "Участники встречи обсудили рабочие вопросы.",
        tasks: [],
      });
    },
  };
}
