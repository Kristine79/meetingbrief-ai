import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import fontkit from "@pdf-lib/fontkit";
import ExcelJS from "exceljs";
import { strFromU8, unzipSync } from "fflate";
import { PDFArray, PDFDict, PDFDocument, PDFName, type PDFFont, type PDFPage } from "pdf-lib";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/features/meeting-analysis/lib/export/pdf-fonts", async () => {
  const fs = await import("node:fs");
  const path = await import("node:path");
  const dir = path.resolve(process.cwd(), "public", "fonts");
  const read = (name: string) => new Uint8Array(fs.readFileSync(path.join(dir, name)));
  const fonts = {
    regular: read("PT_Sans-Web-Regular.ttf"),
    bold: read("PT_Sans-Web-Bold.ttf"),
    italic: read("PT_Sans-Web-Italic.ttf"),
  };
  return { loadPdfFontBytes: async () => fonts };
});

import { createExportFile } from "@/features/meeting-analysis/lib/export/export-file";
import {
  DOCX_FONT,
  DOCX_MIME_TYPE,
  buildDocxBlob,
  createProtocolDocx,
} from "@/features/meeting-analysis/lib/export/docx";
import {
  PDF_MIME_TYPE,
  renderProtocolPdf,
  wrapPdfText,
} from "@/features/meeting-analysis/lib/export/pdf";
import {
  XLSX_MIME_TYPE,
  buildXlsxBlob,
  createProtocolWorkbook,
  estimateWrappedLines,
  sanitizeSpreadsheetText,
} from "@/features/meeting-analysis/lib/export/xlsx";
import {
  MANUAL_MARKER,
  buildMeetingProtocol,
  type MeetingProtocol,
} from "@/features/meeting-analysis/lib/protocol";
import type { MeetingAnalysis } from "@/lib/shared/schemas";

const DATE = new Date(2026, 4, 7, 9, 5);

const SHORT_ANALYSIS: MeetingAnalysis = {
  summary: "Команда готовит запуск личного кабинета и согласовала первые шаги.",
  tasks: [
    {
      id: "t-1",
      title: "Подготовить макет главной страницы",
      assignee: "Мария",
      deadline: "до вторника",
      evidence: "Мария подготовит макет главной страницы до вторника.",
    },
    {
      id: "t-2",
      title: "Проверить форму регистрации",
      assignee: "Борис",
      deadline: null,
      evidence: "Борис проверит форму регистрации.",
    },
  ],
};

const MANUAL_OVERRIDES = {
  "t-1": { deadline: "До пятницы" },
  "t-2": { assignee: "Елена", deadline: "После согласования" },
};

function shortProtocol(): MeetingProtocol {
  return buildMeetingProtocol(SHORT_ANALYSIS, MANUAL_OVERRIDES, DATE);
}

function longProtocol(taskCount = 30): MeetingProtocol {
  const tasks = Array.from({ length: taskCount }, (_, index) => ({
    id: `task-${index + 1}`,
    title:
      `Задача ${index + 1}: подготовить подробный план работ по направлению «Личный кабинет» ` +
      `и согласовать его с командой разработки, дизайна и поддержки пользователей`,
    assignee: index % 3 === 0 ? null : `Участник команды №${index + 1}`,
    deadline: index % 4 === 0 ? null : index % 2 === 0 ? "До пятницы" : "15 января",
    evidence:
      `На встрече обсудили задачу ${index + 1}: участники договорились подготовить подробный ` +
      `план работ и согласовать его с командой до следующей встречи.`,
  }));
  return buildMeetingProtocol(
    {
      summary:
        "Подробное краткое содержание встречи: команда обсудила запуск личного кабинета, " +
        "распределила зоны ответственности и договорилась о контрольных сроках. ".repeat(3),
      tasks,
    },
    { "task-1": { assignee: "Ольга", deadline: "Завтра" } },
    DATE,
  );
}

function unzip(data: Uint8Array | ArrayBuffer): Record<string, Uint8Array> {
  return unzipSync(data instanceof Uint8Array ? data : new Uint8Array(data));
}

function decode(data: Uint8Array): string {
  return strFromU8(data);
}

async function blobBytes(blob: Blob): Promise<Uint8Array> {
  return new Uint8Array(await blob.arrayBuffer());
}

function fontPath(name: string): string {
  return fileURLToPath(new URL(`../../public/fonts/${name}`, import.meta.url));
}

// ---------------------------------------------------------------------------
// Excel / sanitize
// ---------------------------------------------------------------------------

describe("sanitizeSpreadsheetText", () => {
  it("нейтрализует формулы и опасные первые символы", () => {
    expect(sanitizeSpreadsheetText("=SUM(A1:A2)")).toBe("'=SUM(A1:A2)");
    expect(sanitizeSpreadsheetText("+7 999 123-45-67")).toBe("'+7 999 123-45-67");
    expect(sanitizeSpreadsheetText("-1+1")).toBe("'-1+1");
    expect(sanitizeSpreadsheetText("@username")).toBe("'@username");
    expect(sanitizeSpreadsheetText("   =1+1")).toBe("'   =1+1");
    expect(sanitizeSpreadsheetText("\t=1+1")).toBe("'   =1+1");
  });

  it("удаляет управляющие символы, сохраняя переносы строк", () => {
    expect(sanitizeSpreadsheetText("Строка 1\u0000\u0007\nСтрока 2\u001B")).toBe(
      "Строка 1\nСтрока 2",
    );
    expect(sanitizeSpreadsheetText("\u0001Обычный текст")).toBe("'Обычный текст");
    expect(sanitizeSpreadsheetText("Строка 1\r\nСтрока 2")).toBe("Строка 1\nСтрока 2");
  });

  it("не трогает обычный текст, кириллицу и тире", () => {
    expect(sanitizeSpreadsheetText("Подготовить макет — до пятницы")).toBe(
      "Подготовить макет — до пятницы",
    );
    expect(sanitizeSpreadsheetText("15 января")).toBe("15 января");
    expect(sanitizeSpreadsheetText("")).toBe("");
  });
});

describe("estimateWrappedLines", () => {
  it("учитывает длинные слова и абзацы", () => {
    expect(estimateWrappedLines("Короткий текст", 55)).toBe(1);
    expect(estimateWrappedLines("", 10)).toBe(1);
    expect(estimateWrappedLines("а".repeat(120), 10)).toBeGreaterThan(1);
    expect(estimateWrappedLines("Первая строка\nВторая строка", 55)).toBe(2);
  });
});

describe("Excel-экспорт", () => {
  it("создаёт три листа с нужными названиями", () => {
    const workbook = createProtocolWorkbook(shortProtocol());
    expect(workbook.worksheets.map((sheet) => sheet.name)).toEqual([
      "Задачи",
      "Решения",
      "Итоги встречи",
    ]);
  });

  it("оформляет лист «Задачи»: колонки, заголовки, freeze, autofilter, wrap, top", async () => {
    const protocol = shortProtocol();
    const buffer = await createProtocolWorkbook(protocol).xlsx.writeBuffer();
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer as unknown as ArrayBuffer);

    const sheet = workbook.getWorksheet("Задачи");
    expect(sheet).toBeDefined();
    if (!sheet) return;

    // Ширины колонок A–F: 6 / 55 / 25 / 22 / 65 / 25.
    const widths = [1, 2, 3, 4, 5, 6].map((column) => sheet.getColumn(column).width);
    expect(widths).toEqual([6, 55, 25, 22, 65, 25]);

    // Заголовки и значения строк.
    const headers = [1, 2, 3, 4, 5, 6].map((column) => sheet.getRow(1).getCell(column).value);
    expect(headers).toEqual([
      "№",
      "Задача",
      "Ответственный",
      "Срок",
      "Подтверждающая цитата",
      "Ручное уточнение",
    ]);

    const row2 = [1, 2, 3, 4, 5, 6].map((column) => sheet.getRow(2).getCell(column).value);
    expect(row2).toEqual([
      1,
      "Подготовить макет главной страницы",
      "Мария",
      "До пятницы",
      "Мария подготовит макет главной страницы до вторника.",
      `Срок (${MANUAL_MARKER})`,
    ]);

    const row3 = [1, 2, 3, 4, 5, 6].map((column) => sheet.getRow(3).getCell(column).value);
    expect(row3).toEqual([
      2,
      "Проверить форму регистрации",
      "Елена",
      "После согласования",
      "Борис проверит форму регистрации.",
      `Ответственный (${MANUAL_MARKER}); Срок (${MANUAL_MARKER})`,
    ]);

    // Закреплена первая строка и включён автофильтр.
    expect(sheet.views[0]).toMatchObject({ state: "frozen", ySplit: 1 });
    // ExcelJS при чтении возвращает диапазон строкой.
    expect(sheet.autoFilter).toBe("A1:F3");

    // Стили заголовка: жирный шрифт, заливка, выравнивание и перенос.
    const headerCell = sheet.getRow(1).getCell(2);
    expect(headerCell.font?.bold).toBe(true);
    expect(headerCell.fill).toMatchObject({ type: "pattern", pattern: "solid" });
    expect(headerCell.alignment).toMatchObject({ vertical: "middle", wrapText: true });

    // Данные: перенос текста, выравнивание по верху, текстовый формат.
    for (const rowNumber of [2, 3]) {
      for (const column of [2, 3, 4, 5, 6]) {
        const cell = sheet.getRow(rowNumber).getCell(column);
        expect(cell.alignment).toMatchObject({ vertical: "top", wrapText: true });
        expect(cell.numFmt).toBe("@");
      }
    }
    expect(sheet.getRow(2).height).toBeGreaterThanOrEqual(20);
  });

  it("заполняет лист «Решения» честным пояснением, а «Итоги встречи» — резюме и датой", async () => {
    const buffer = await createProtocolWorkbook(shortProtocol()).xlsx.writeBuffer();
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer as unknown as ArrayBuffer);

    const decisions = workbook.getWorksheet("Решения");
    const summary = workbook.getWorksheet("Итоги встречи");
    expect(decisions).toBeDefined();
    expect(summary).toBeDefined();
    if (!decisions || !summary) return;

    expect([1, 2, 3].map((column) => decisions.getRow(1).getCell(column).value)).toEqual([
      "№",
      "Решение",
      "Подтверждающая цитата",
    ]);
    expect(String(decisions.getRow(2).getCell(1).value)).toContain(
      "решения отдельно не выделяются",
    );

    expect([1, 2].map((column) => summary.getRow(1).getCell(column).value)).toEqual([
      "Раздел",
      "Содержание",
    ]);
    const summaryRows = [2, 3, 4, 5].map((row) => [
      summary.getRow(row).getCell(1).value,
      String(summary.getRow(row).getCell(2).value),
    ]);
    expect(summaryRows.map(([label]) => label)).toEqual([
      "Дата формирования отчёта",
      "Краткое содержание",
      "Принятые решения",
      "Задачи и поручения",
    ]);
    expect(summaryRows[0]![1]).toBe("7 мая 2026 г.");
    expect(summaryRows[1]![1]).toBe(SHORT_ANALYSIS.summary);
    expect(summaryRows[3]![1]).toContain("Всего задач: 2");
  });

  it("корректно обрабатывает пустой список задач", async () => {
    const protocol = buildMeetingProtocol(
      { summary: "Обсудили планы без задач.", tasks: [] },
      {},
      DATE,
    );
    const buffer = await createProtocolWorkbook(protocol).xlsx.writeBuffer();
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer as unknown as ArrayBuffer);
    const sheet = workbook.getWorksheet("Задачи");
    expect(sheet).toBeDefined();
    if (!sheet) return;
    expect(sheet.getRow(2).getCell(1).value).toBe("Задач не найдено.");
    expect(sheet.autoFilter).toBeUndefined();
    const summary = workbook.getWorksheet("Итоги встречи");
    expect(summary?.getRow(5).getCell(2).value).toBe("Задач не найдено.");
  });

  it("не записывает формулы в XLSX и экранирует опасные значения", async () => {
    const analysis: MeetingAnalysis = {
      summary: "=1+1 и ещё немного текста",
      tasks: [
        {
          id: "danger",
          title: "=SUM(A1:A2)",
          assignee: "+7 999 000-00-00",
          deadline: "-1",
          evidence: "@cmd\u0000\u0007 и\u001B текст",
        },
        {
          id: "danger-2",
          title: '  =HYPERLINK("http://evil.example")',
          assignee: null,
          deadline: null,
          evidence: "Обычная цитата",
        },
      ],
    };
    const protocol = buildMeetingProtocol(analysis, {}, DATE);
    const blob = await buildXlsxBlob(protocol);
    expect(blob.type).toBe(XLSX_MIME_TYPE);

    const bytes = await blobBytes(blob);
    const files = unzip(bytes);

    // Ни на одном листе нет формул.
    for (const name of Object.keys(files)) {
      if (!/^xl\/worksheets\/sheet\d+\.xml$/.test(name)) continue;
      const xml = decode(files[name]!);
      expect(xml, `формулы в ${name}`).not.toMatch(/<f[\s>]/);
    }

    const sharedStrings = decode(files["xl/sharedStrings.xml"]!);
    // Апостроф в XML экранируется как &apos;.
    expect(sharedStrings).toContain("&apos;=SUM(A1:A2)");
    expect(sharedStrings).toContain("&apos;+7 999 000-00-00");
    expect(sharedStrings).toContain("&apos;-1");
    expect(sharedStrings).toContain("&apos;@cmd и текст");
    expect(sharedStrings).toContain("&apos;  =HYPERLINK(");
    expect(sharedStrings).toContain("&apos;=1+1 и ещё немного текста");
    // Управляющие символы не попали в файл.
    expect(sharedStrings).not.toMatch(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/);

    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(
      bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer,
    );
    const sheet = workbook.getWorksheet("Задачи");
    expect(sheet?.getRow(2).getCell(2).value).toBe("'=SUM(A1:A2)");
    expect(sheet?.getRow(2).getCell(3).value).toBe("'+7 999 000-00-00");
    expect(sheet?.getRow(3).getCell(2).value).toBe('\'  =HYPERLINK("http://evil.example")');
    expect(sheet?.getRow(2).getCell(4).value).toBe("'-1");
    expect(sheet?.getRow(3).getCell(3).value).toBe("не указан");
    expect(sheet?.getRow(3).getCell(4).value).toBe("не указан");
    expect(sheet?.getRow(2).getCell(6).value).toBe("—");
  });

  it("длинный протокол целиком попадает в книгу", async () => {
    const protocol = longProtocol(30);
    const buffer = await createProtocolWorkbook(protocol).xlsx.writeBuffer();
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer as unknown as ArrayBuffer);
    const sheet = workbook.getWorksheet("Задачи");
    expect(sheet).toBeDefined();
    expect(sheet?.rowCount).toBe(31);
    expect(sheet?.autoFilter).toBe("A1:F31");
    expect(sheet?.getRow(2).getCell(6).value).toBe(
      `Ответственный (${MANUAL_MARKER}); Срок (${MANUAL_MARKER})`,
    );
    expect(sheet?.getRow(3).getCell(6).value).toBe("—");
  });
});

// ---------------------------------------------------------------------------
// Word (DOCX)
// ---------------------------------------------------------------------------

describe("Word-экспорт (DOCX)", () => {
  it("формирует настоящий DOCX с A4, полями 20 мм, разделами, таблицей и колонтитулом", async () => {
    const protocol = longProtocol(12);
    const blob = await buildDocxBlob(protocol);
    expect(blob.type).toBe(DOCX_MIME_TYPE);

    const bytes = await blobBytes(blob);
    expect(Array.from(bytes.slice(0, 2))).toEqual([0x50, 0x4b]); // ZIP

    const files = unzip(bytes);
    const documentXml = decode(files["word/document.xml"]!);
    const stylesXml = decode(files["word/styles.xml"]!);
    const footerName = Object.keys(files).find((name) => /^word\/footer\d*\.xml$/.test(name));
    expect(footerName).toBeDefined();
    const footerXml = decode(files[footerName!]!);
    const settingsXml = files["word/settings.xml"] ? decode(files["word/settings.xml"]!) : "";

    // A4 (210 × 297 мм) и поля 20 мм (1134 twips).
    const pageSize = documentXml.match(/<w:pgSz[^>]*w:w="(\d+)"[^>]*w:h="(\d+)"/);
    expect(pageSize).not.toBeNull();
    expect(Number(pageSize![1])).toBeGreaterThanOrEqual(11905);
    expect(Number(pageSize![1])).toBeLessThanOrEqual(11907);
    expect(Number(pageSize![2])).toBeGreaterThanOrEqual(16837);
    expect(Number(pageSize![2])).toBeLessThanOrEqual(16839);

    const margins = documentXml.match(/<w:pgMar[^>]*>/)?.[0] ?? "";
    for (const side of ["top", "right", "bottom", "left"]) {
      const value = Number(margins.match(new RegExp(`w:${side}="(\\d+)"`))?.[1]);
      expect(value, `поле ${side}`).toBeGreaterThanOrEqual(1133);
      expect(value, `поле ${side}`).toBeLessThanOrEqual(1135);
    }
    expect(Number(margins.match(/w:footer="(\d+)"/)?.[1])).toBeGreaterThan(0);

    // Заголовок, дата и разделы.
    expect(documentXml).toContain("MEETINGBRIEF AI");
    expect(documentXml).toContain("Протокол встречи");
    expect(documentXml).toContain("Дата формирования отчёта: 7 мая 2026 г.");
    expect(documentXml).toContain("1. Краткое содержание");
    expect(documentXml).toContain("2. Принятые решения");
    expect(documentXml).toContain("3. Задачи и поручения");
    expect(documentXml).toContain("4. Подтверждающие цитаты");
    expect(documentXml).toContain("решения отдельно не выделяются");

    // Таблица: заголовок повторяется на страницах, строки не рвутся, 4 колонки.
    expect(documentXml).toContain("<w:tblHeader/>");
    expect(documentXml).toContain("<w:cantSplit/>");
    expect((documentXml.match(/<w:tblGrid>/g) ?? []).length).toBe(1);
    expect((documentXml.match(/<w:gridCol /g) ?? []).length).toBe(4);
    expect(documentXml).toContain("№");
    expect(documentXml).toContain("Задача");
    expect(documentXml).toContain("Ответственный");
    expect(documentXml).toContain("Срок");

    // Ручные уточнения помечены, оригинал AI и evidence сохранены.
    expect(documentXml).toContain("Ольга");
    expect(documentXml).toContain("Завтра");
    expect(documentXml).toContain(`(${MANUAL_MARKER})`);
    expect(documentXml).toContain("уточнено вручную» означает");
    expect(documentXml).toContain("«На встрече обсудили задачу 1:".slice(1));

    // Все 12 задач и цитат на месте.
    for (let index = 1; index <= 12; index += 1) {
      const titlePrefix = `Задача ${index}:`;
      expect(documentXml.split(titlePrefix).length - 1, titlePrefix).toBeGreaterThanOrEqual(2);
    }

    // Пустые поля: «не указан» без выдуманных значений.
    expect(documentXml).toContain("не указан");

    // Шрифт, размеры 11pt / 20pt / 14pt и межстрочный интервал.
    expect(stylesXml).toContain(DOCX_FONT);
    expect(stylesXml).toContain('w:val="22"'); // 11 pt
    expect(documentXml).toContain('w:val="40"'); // 20 pt — заголовок
    expect(documentXml).toContain('w:val="28"'); // 14 pt — раздел
    expect(documentXml).toContain('w:line="288"'); // 1.2
    expect(stylesXml).toContain('w:ascii="Calibri"');
    expect(settingsXml).toBeTypeOf("string");

    // Колонтитул с номерами страниц.
    expect(footerXml).toContain("Страница ");
    expect(footerXml).toContain("PAGE");
    expect(footerXml).toContain("NUMPAGES");
  });

  it("формирует пустые состояния без задач", async () => {
    const protocol = buildMeetingProtocol({ summary: "Короткая встреча.", tasks: [] }, {}, DATE);
    const bytes = await blobBytes(await buildDocxBlob(protocol));
    const documentXml = decode(unzip(bytes)["word/document.xml"]!);
    expect(documentXml).toContain("Задач не найдено.");
    expect(documentXml).toContain("Подтверждающих цитат нет.");
    expect(documentXml).not.toContain("<w:tbl>");
    expect(documentXml).not.toContain(MANUAL_MARKER_NOTE_TEXT);
  });

  it("createProtocolDocx не мутирует протокол", () => {
    const protocol = shortProtocol();
    const before = protocol.tasks.map((task) => ({ ...task }));
    createProtocolDocx(protocol);
    expect(protocol.tasks).toEqual(before);
  });
});

const MANUAL_MARKER_NOTE_TEXT = "означает, что поле изменено пользователем";

// ---------------------------------------------------------------------------
// PDF
// ---------------------------------------------------------------------------

interface ExtractedPdf {
  pageCount: number;
  pages: string[];
  fullText: string;
}

async function extractPdfText(bytes: Uint8Array): Promise<ExtractedPdf> {
  const loadingTask = getDocument({
    data: new Uint8Array(bytes),
    disableFontFace: true,
    useSystemFonts: false,
    verbosity: 0,
  });
  const pdf = await loadingTask.promise;
  const pages: string[] = [];
  for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
    const page = await pdf.getPage(pageNumber);
    const content = await page.getTextContent();
    const text = content.items
      .map((item) => ("str" in item ? item.str : ""))
      .join(" ")
      .replace(/\s+/g, " ")
      .trim();
    pages.push(text);
  }
  await loadingTask.destroy();
  return { pageCount: pdf.numPages, pages, fullText: pages.join("\n") };
}

function collectEmbeddedFonts(doc: PDFDocument): {
  fonts: number;
  embedded: number;
  subtypes: string[];
} {
  let fonts = 0;
  let embedded = 0;
  const subtypes: string[] = [];
  const seen = new Set<string>();

  for (const page of doc.getPages()) {
    const resources = page.node.Resources();
    const fontDict = resources?.lookup(PDFName.of("Font"), PDFDict);
    if (!fontDict) continue;
    for (const [, fontRef] of fontDict.entries()) {
      const key = fontRef.toString();
      if (seen.has(key)) continue;
      seen.add(key);
      const font = doc.context.lookup(fontRef, PDFDict);
      fonts += 1;
      subtypes.push(font.get(PDFName.of("Subtype"))?.toString() ?? "");
      const descendants = font.lookup(PDFName.of("DescendantFonts"), PDFArray);
      if (!descendants) continue;
      for (let index = 0; index < descendants.size(); index += 1) {
        const cidFont = doc.context.lookup(descendants.get(index), PDFDict);
        const descriptor = cidFont.lookup(PDFName.of("FontDescriptor"), PDFDict);
        if (descriptor?.get(PDFName.of("FontFile2"))) embedded += 1;
      }
    }
  }
  return { fonts, embedded, subtypes };
}

async function createFontFromDisk(): Promise<PDFFont> {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const bytes = readFileSync(fontPath("PT_Sans-Web-Regular.ttf"));
  return doc.embedFont(new Uint8Array(bytes), { subset: true });
}

describe("PDF-экспорт", () => {
  it("генерирует настоящий многостраничный PDF A4 с кириллицей, таблицей и номерами страниц", async () => {
    const protocol = longProtocol(28);
    const bytes = await renderProtocolPdf(protocol, {
      regular: new Uint8Array(readFileSync(fontPath("PT_Sans-Web-Regular.ttf"))),
      bold: new Uint8Array(readFileSync(fontPath("PT_Sans-Web-Bold.ttf"))),
      italic: new Uint8Array(readFileSync(fontPath("PT_Sans-Web-Italic.ttf"))),
    });

    // Сигнатура PDF.
    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe("%PDF-");

    const pdf = await PDFDocument.load(bytes);
    const pageCount = pdf.getPageCount();
    expect(pageCount).toBeGreaterThanOrEqual(3);
    for (const page of pdf.getPages()) {
      const { width, height } = page.getSize();
      expect(width).toBeCloseTo(595.28, 1);
      expect(height).toBeCloseTo(841.89, 1);
    }

    // Все шрифты — встроенные Type0 (CID) с FontFile2, без стандартных Helvetica.
    const fontInfo = collectEmbeddedFonts(pdf);
    expect(fontInfo.fonts).toBeGreaterThanOrEqual(3);
    expect(fontInfo.embedded).toBeGreaterThanOrEqual(3);
    expect(fontInfo.subtypes.every((subtype) => subtype === "/Type0")).toBe(true);

    const extracted = await extractPdfText(bytes);
    expect(extracted.pageCount).toBe(pageCount);

    const firstPage = extracted.pages[0]!;
    expect(firstPage).toContain("MEETINGBRIEF AI");
    expect(firstPage).toContain("Протокол встречи");
    expect(firstPage).toContain("Дата формирования отчёта: 7 мая 2026 г.");
    expect(firstPage).toContain("1. Краткое содержание");
    expect(firstPage).toContain("2. Принятые решения");
    expect(firstPage).toContain("3. Задачи и поручения");
    expect(firstPage).toContain("Страница 1 из");

    // Таблица продолжается на следующих страницах с повтором заголовка.
    expect(extracted.pages[1]).toContain("№");
    expect(extracted.pages[1]).toContain("Задача");
    expect(extracted.pages[1]).toContain("Ответственный");
    expect(extracted.pages[1]).toContain("Срок");
    expect(extracted.pages[1]).toMatch(/Задача \d+:/);

    // Русский текст и ручные пометки извлекаются как текст.
    const fullText = extracted.fullText;
    expect(fullText).toContain("Ольга");
    expect(fullText).toContain("Завтра");
    expect(fullText).toContain(MANUAL_MARKER);
    expect(fullText).toContain("4. Подтверждающие цитаты");
    expect(fullText).toContain("«На встрече обсудили задачу 1");
    expect(fullText).toContain("«На встрече обсудили задачу 28");
    expect(fullText).toContain("не указан");

    // Номера страниц на каждой странице.
    for (let index = 0; index < pageCount; index += 1) {
      expect(extracted.pages[index]).toContain(`Страница ${index + 1} из ${pageCount}`);
      expect(extracted.pages[index]).toContain("MeetingBrief AI · Протокол встречи");
    }
  });

  it("переносит длинные строки и слова без обрезки", async () => {
    const font = await createFontFromDisk();
    const maxWidth = 120;
    const longWord = "ОченьДлинноеСловоБезПробелов".repeat(6);
    const lines = wrapPdfText(`Начало ${longWord} конец`, font, 11, maxWidth);

    expect(lines.length).toBeGreaterThan(2);
    for (const line of lines) {
      expect(font.widthOfTextAtSize(line, 11)).toBeLessThanOrEqual(maxWidth + 0.01);
    }
    expect(lines.join("").replace(/\s+/g, "")).toBe(`Начало${longWord}конец`);
    expect(lines[0]).toBe("Начало");
    expect(wrapPdfText("", font, 11, maxWidth)).toEqual([""]);
    expect(wrapPdfText("Первая строка\n\nТретья строка", font, 11, maxWidth)).toEqual([
      "Первая строка",
      "",
      "Третья строка",
    ]);
  });

  it("корректно рендерит пустые состояния без задач", async () => {
    const protocol = buildMeetingProtocol({ summary: "Встреча без задач.", tasks: [] }, {}, DATE);
    const bytes = await renderProtocolPdf(protocol, {
      regular: new Uint8Array(readFileSync(fontPath("PT_Sans-Web-Regular.ttf"))),
      bold: new Uint8Array(readFileSync(fontPath("PT_Sans-Web-Bold.ttf"))),
      italic: new Uint8Array(readFileSync(fontPath("PT_Sans-Web-Italic.ttf"))),
    });
    const extracted = await extractPdfText(bytes);
    expect(extracted.pageCount).toBe(1);
    expect(extracted.fullText).toContain("Встреча без задач.");
    expect(extracted.fullText).toContain("Задач не найдено.");
    expect(extracted.fullText).toContain("Подтверждающих цитат нет.");
    expect(extracted.fullText).toContain("Страница 1 из 1");
  });

  it("A4-страницы не обрезают длинный заголовок и цитаты (все задачи присутствуют)", async () => {
    const protocol = longProtocol(8);
    const bytes = await renderProtocolPdf(protocol, {
      regular: new Uint8Array(readFileSync(fontPath("PT_Sans-Web-Regular.ttf"))),
      bold: new Uint8Array(readFileSync(fontPath("PT_Sans-Web-Bold.ttf"))),
      italic: new Uint8Array(readFileSync(fontPath("PT_Sans-Web-Italic.ttf"))),
    });
    const extracted = await extractPdfText(bytes);
    for (let index = 1; index <= 8; index += 1) {
      expect(extracted.fullText, `задача ${index}`).toContain(`Задача ${index}:`);
      expect(extracted.fullText, `цитата ${index}`).toContain(`обсудили задачу ${index}:`);
    }
  });
});

// ---------------------------------------------------------------------------
// Единая точка экспорта
// ---------------------------------------------------------------------------

describe("createExportFile", () => {
  const expectedNames = {
    docx: "MeetingBrief-2026-05-07.docx",
    pdf: "MeetingBrief-2026-05-07.pdf",
    xlsx: "MeetingBrief-2026-05-07.xlsx",
    md: "MeetingBrief-2026-05-07.md",
  } as const;

  it("возвращает файлы всех четырёх форматов с правильными именами и MIME-типами", async () => {
    const protocol = shortProtocol();
    const docx = await createExportFile("docx", protocol, DATE);
    const pdf = await createExportFile("pdf", protocol, DATE);
    const xlsx = await createExportFile("xlsx", protocol, DATE);
    const md = await createExportFile("md", protocol, DATE);

    expect(docx.filename).toBe(expectedNames.docx);
    expect(docx.blob.type).toBe(DOCX_MIME_TYPE);
    expect(pdf.filename).toBe(expectedNames.pdf);
    expect(pdf.blob.type).toBe(PDF_MIME_TYPE);
    expect(xlsx.filename).toBe(expectedNames.xlsx);
    expect(xlsx.blob.type).toBe(XLSX_MIME_TYPE);
    expect(md.filename).toBe(expectedNames.md);
    expect(md.blob.type).toBe("text/markdown;charset=utf-8");

    // Каждый файл — валидный контейнер/документ своего формата.
    const docxFiles = unzip(await blobBytes(docx.blob));
    expect(Object.keys(docxFiles)).toContain("word/document.xml");
    const pdfBytes = await blobBytes(pdf.blob);
    expect(new TextDecoder().decode(pdfBytes.slice(0, 5))).toBe("%PDF-");
    const xlsxFiles = unzip(await blobBytes(xlsx.blob));
    expect(Object.keys(xlsxFiles)).toContain("xl/workbook.xml");

    const markdown = await md.blob.text();
    expect(markdown).toContain("# MeetingBrief — итоги встречи");
    expect(markdown).toContain("Дата формирования отчёта: 7 мая 2026 г.");
    expect(markdown).toContain("До пятницы (уточнено вручную)");
    expect(markdown).toContain("Елена (уточнено вручную)");
    expect(markdown).toContain("После согласования (уточнено вручную)");
    expect(markdown).toContain("Мария подготовит макет главной страницы до вторника.");
  });

  it("использует переданную дату формирования для документа и имени файла", async () => {
    const protocol = shortProtocol();
    const otherDate = new Date(2027, 0, 3, 12, 0);
    const file = await createExportFile("md", protocol, otherDate);
    expect(file.filename).toBe("MeetingBrief-2027-01-03.md");
    expect(await file.blob.text()).toContain("Дата формирования отчёта: 3 января 2027 г.");
  });

  it("все форматы строятся из одного и того же протокола с ручными уточнениями", async () => {
    // Один и тот же protocol передаётся во все генераторы: проверим, что ручные
    // значения и evidence присутствуют и в DOCX, и в PDF, и в XLSX, и в Markdown.
    const protocol = shortProtocol();
    const [docx, pdf, xlsx, md] = await Promise.all([
      createExportFile("docx", protocol, DATE),
      createExportFile("pdf", protocol, DATE),
      createExportFile("xlsx", protocol, DATE),
      createExportFile("md", protocol, DATE),
    ]);

    const docxXml = decode(unzip(await blobBytes(docx.blob))["word/document.xml"]!);
    expect(docxXml).toContain("До пятницы");
    expect(docxXml).toContain("Елена");

    const pdfText = (await extractPdfText(await blobBytes(pdf.blob))).fullText;
    expect(pdfText).toContain("До пятницы");
    expect(pdfText).toContain("Елена");
    expect(pdfText).toContain("После согласования");

    const workbook = new ExcelJS.Workbook();
    const xlsxBytes = await blobBytes(xlsx.blob);
    await workbook.xlsx.load(
      xlsxBytes.buffer.slice(
        xlsxBytes.byteOffset,
        xlsxBytes.byteOffset + xlsxBytes.byteLength,
      ) as ArrayBuffer,
    );
    const sheet = workbook.getWorksheet("Задачи");
    expect(sheet?.getRow(2).getCell(4).value).toBe("До пятницы");
    expect(sheet?.getRow(3).getCell(3).value).toBe("Елена");
    expect(sheet?.getRow(3).getCell(4).value).toBe("После согласования");

    const markdown = await md.blob.text();
    expect(markdown).toContain("До пятницы (уточнено вручную)");
    expect(markdown).toContain("Елена (уточнено вручную)");

    // Цитаты-основания не зависят от ручных правок.
    for (const [, text] of [
      ["docx", docxXml],
      ["pdf", pdfText],
      ["md", markdown],
    ] as const) {
      expect(text).not.toContain("Елена проверит форму");
      expect(text).toContain("Борис проверит форму регистрации.");
    }
  });
});

// Type-level проверка, что PDFPage импортируется и помогает в типах (не используется в рантайме).
export type _PdfPage = PDFPage;
