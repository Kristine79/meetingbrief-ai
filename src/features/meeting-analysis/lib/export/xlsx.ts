import type { Alignment, Borders, Fill, Font, Workbook, Worksheet } from "exceljs";
import ExcelJS from "exceljs/dist/exceljs.min.js";

import {
  EMPTY_VALUE_EXPORT,
  describeManualChanges,
  formatReportDate,
  stripUnsafeControlChars,
  type MeetingProtocol,
} from "../protocol";

export const XLSX_MIME_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

const FONT_NAME = "Calibri";
const COLORS = {
  ink: "FF1E2521",
  muted: "FF5E675F",
  primary: "FF1C4A38",
  headerFill: "FFE8F0EA",
  border: "FFDDD6C6",
} as const;

const HEADER_FILL: Fill = {
  type: "pattern",
  pattern: "solid",
  fgColor: { argb: COLORS.headerFill },
};

const CELL_BORDER: Partial<Borders> = {
  top: { style: "thin", color: { argb: COLORS.border } },
  left: { style: "thin", color: { argb: COLORS.border } },
  bottom: { style: "thin", color: { argb: COLORS.border } },
  right: { style: "thin", color: { argb: COLORS.border } },
};

const HEADER_BORDER: Partial<Borders> = {
  bottom: { style: "medium", color: { argb: "FFC5D8CC" } },
};

const HEADER_FONT: Partial<Font> = {
  name: FONT_NAME,
  size: 11,
  bold: true,
  color: { argb: COLORS.primary },
};

/**
 * Защита от spreadsheet formula injection.
 *
 * Все значения записываются в ячейки как строки (ExcelJS хранит их в sharedStrings,
 * а не как формулы). Дополнительно: управляющие символы удаляются, а строки,
 * начинающиеся с =, +, -, @ (в т.ч. после пробелов/управляющих символов),
 * получают ведущий апостроф и текстовый формат ячейки.
 */
export function sanitizeSpreadsheetText(value: string): string {
  const hadLeadingControl = /^[\u0000-\u001F\u007F]/.test(value);
  const cleaned = stripUnsafeControlChars(value.replace(/\r\n?/g, "\n")).replace(/\t/g, "   ");
  if (cleaned.length === 0) return cleaned;

  const trimmedStart = cleaned.replace(/^\s+/, "");
  const startsWithFormulaTrigger = /^[=+\-@]/.test(trimmedStart);
  return hadLeadingControl || startsWithFormulaTrigger ? `'${cleaned}` : cleaned;
}

/** Оценка числа строк при переносе текста в колонке заданной ширины. */
export function estimateWrappedLines(value: string, columnWidth: number): number {
  const charsPerLine = Math.max(4, Math.floor(columnWidth * 0.95));
  let totalLines = 0;

  for (const paragraph of value.replace(/\r\n?/g, "\n").split("\n")) {
    const words = paragraph.split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      totalLines += 1;
      continue;
    }

    let lines = 1;
    let current = 0;
    for (const word of words) {
      const length = Array.from(word).length;
      if (current === 0) {
        if (length > charsPerLine) {
          lines += Math.ceil(length / charsPerLine) - 1;
          current = length % charsPerLine || charsPerLine;
        } else {
          current = length;
        }
      } else if (current + 1 + length <= charsPerLine) {
        current += 1 + length;
      } else {
        lines += 1;
        if (length > charsPerLine) {
          lines += Math.ceil(length / charsPerLine) - 1;
          current = length % charsPerLine || charsPerLine;
        } else {
          current = length;
        }
      }
    }
    totalLines += lines;
  }

  return Math.max(1, totalLines);
}

function rowHeightFor(values: string[], widths: number[]): number {
  const lines = Math.max(
    ...values.map((value, index) => estimateWrappedLines(value, widths[index] ?? 20)),
  );
  return Math.min(409, Math.max(20, lines * 14 + 6));
}

interface HeaderCellOptions {
  align?: "left" | "center";
}

function writeHeaderRow(sheet: Worksheet, headers: string[], options?: HeaderCellOptions[]): void {
  const row = sheet.getRow(1);
  headers.forEach((header, index) => {
    const cell = row.getCell(index + 1);
    cell.value = sanitizeSpreadsheetText(header);
    cell.font = HEADER_FONT;
    cell.fill = HEADER_FILL;
    cell.border = HEADER_BORDER;
    const alignment: Partial<Alignment> = {
      vertical: "middle",
      horizontal: options?.[index]?.align ?? "left",
      wrapText: true,
    };
    cell.alignment = alignment;
    cell.numFmt = "@";
  });
  row.height = 24;
}

interface DataCellOptions {
  align?: "left" | "center";
  italic?: boolean;
  muted?: boolean;
  bold?: boolean;
}

function writeTextCell(
  sheet: Worksheet,
  rowNumber: number,
  columnNumber: number,
  value: string,
  options?: DataCellOptions,
): void {
  const cell = sheet.getCell(rowNumber, columnNumber);
  cell.value = sanitizeSpreadsheetText(value);
  cell.numFmt = "@";
  cell.font = {
    name: FONT_NAME,
    size: 10.5,
    italic: options?.italic,
    bold: options?.bold,
    color: { argb: options?.muted ? COLORS.muted : COLORS.ink },
  };
  cell.alignment = {
    vertical: "top",
    horizontal: options?.align ?? "left",
    wrapText: true,
  };
  cell.border = CELL_BORDER;
}

function writeNumberCell(
  sheet: Worksheet,
  rowNumber: number,
  columnNumber: number,
  value: number,
): void {
  const cell = sheet.getCell(rowNumber, columnNumber);
  cell.value = value;
  cell.font = { name: FONT_NAME, size: 10.5, color: { argb: COLORS.muted } };
  cell.alignment = { vertical: "top", horizontal: "center", wrapText: true };
  cell.border = CELL_BORDER;
}

function writeNoteRow(sheet: Worksheet, note: string, lastColumn: number): void {
  const rowNumber = 2;
  sheet.mergeCells(rowNumber, 1, rowNumber, lastColumn);
  writeTextCell(sheet, rowNumber, 1, note, { italic: true, muted: true });
  // Оформляем границы всей объединённой области.
  for (let column = 2; column <= lastColumn; column += 1) {
    const cell = sheet.getCell(rowNumber, column);
    cell.border = CELL_BORDER;
  }
  sheet.getRow(rowNumber).height = rowHeightFor([note], [35 * lastColumn]);
}

const TASKS_HEADERS = [
  "№",
  "Задача",
  "Ответственный",
  "Срок",
  "Подтверждающая цитата",
  "Ручное уточнение",
];
const TASKS_WIDTHS = [6, 55, 25, 22, 65, 25];

function buildTasksSheet(workbook: Workbook, protocol: MeetingProtocol): void {
  const sheet = workbook.addWorksheet("Задачи", {
    views: [{ state: "frozen", ySplit: 1 }],
  });
  TASKS_WIDTHS.forEach((width, index) => {
    sheet.getColumn(index + 1).width = width;
  });
  writeHeaderRow(sheet, TASKS_HEADERS, [
    { align: "center" },
    { align: "left" },
    { align: "left" },
    { align: "left" },
    { align: "left" },
    { align: "left" },
  ]);

  if (protocol.tasks.length === 0) {
    writeNoteRow(sheet, "Задач не найдено.", TASKS_WIDTHS.length);
    return;
  }

  protocol.tasks.forEach((task, index) => {
    const rowNumber = index + 2;
    const assignee = task.assignee ?? EMPTY_VALUE_EXPORT;
    const deadline = task.deadline ?? EMPTY_VALUE_EXPORT;
    const manual = describeManualChanges(task);
    const rowValues = [String(task.number), task.title, assignee, deadline, task.evidence, manual];

    writeNumberCell(sheet, rowNumber, 1, task.number);
    writeTextCell(sheet, rowNumber, 2, task.title);
    writeTextCell(sheet, rowNumber, 3, assignee, {
      muted: task.assignee === null,
      italic: task.assignee === null,
    });
    writeTextCell(sheet, rowNumber, 4, deadline, {
      muted: task.deadline === null,
      italic: task.deadline === null,
    });
    writeTextCell(sheet, rowNumber, 5, task.evidence);
    writeTextCell(sheet, rowNumber, 6, manual, {
      muted: !task.assigneeManual && !task.deadlineManual,
    });

    sheet.getRow(rowNumber).height = rowHeightFor(rowValues, TASKS_WIDTHS);
  });

  sheet.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: protocol.tasks.length + 1, column: TASKS_WIDTHS.length },
  };
}

function buildDecisionsSheet(workbook: Workbook): void {
  const sheet = workbook.addWorksheet("Решения", {
    views: [{ state: "frozen", ySplit: 1 }],
  });
  const widths = [6, 70, 70];
  widths.forEach((width, index) => {
    sheet.getColumn(index + 1).width = width;
  });
  writeHeaderRow(sheet, ["№", "Решение", "Подтверждающая цитата"]);
  writeNoteRow(
    sheet,
    "В текущей версии анализа решения отдельно не выделяются. Итоги встречи — на листе «Итоги встречи».",
    widths.length,
  );
}

function buildSummarySheet(
  workbook: Workbook,
  protocol: MeetingProtocol,
  decisionsNote: string,
): void {
  const sheet = workbook.addWorksheet("Итоги встречи", {
    views: [{ state: "frozen", ySplit: 1 }],
  });
  const widths = [32, 100];
  widths.forEach((width, index) => {
    sheet.getColumn(index + 1).width = width;
  });
  writeHeaderRow(sheet, ["Раздел", "Содержание"]);

  const tasksSummary =
    protocol.tasks.length > 0
      ? `Всего задач: ${protocol.tasks.length}. Подробный реестр — на листе «Задачи».`
      : "Задач не найдено.";

  const rows: [string, string][] = [
    ["Дата формирования отчёта", formatReportDate(protocol.generatedAt)],
    ["Краткое содержание", protocol.summary],
    ["Принятые решения", decisionsNote],
    ["Задачи и поручения", tasksSummary],
  ];

  rows.forEach(([label, value], index) => {
    const rowNumber = index + 2;
    writeTextCell(sheet, rowNumber, 1, label, { bold: true });
    writeTextCell(sheet, rowNumber, 2, value);
    sheet.getRow(rowNumber).height = rowHeightFor([label, value], widths);
  });
}

/** Создаёт книгу Excel из трёх листов: «Задачи», «Решения», «Итоги встречи». */
export function createProtocolWorkbook(protocol: MeetingProtocol): Workbook {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "MeetingBrief AI";
  workbook.lastModifiedBy = "MeetingBrief AI";
  workbook.created = protocol.generatedAt;
  workbook.modified = protocol.generatedAt;
  workbook.title = "MeetingBrief AI — Протокол встречи";

  buildTasksSheet(workbook, protocol);
  buildDecisionsSheet(workbook);
  buildSummarySheet(
    workbook,
    protocol,
    "Отдельный перечень решений в текущей версии анализа не формируется.",
  );

  return workbook;
}

export async function buildXlsxBlob(protocol: MeetingProtocol): Promise<Blob> {
  const workbook = createProtocolWorkbook(protocol);
  const buffer = await workbook.xlsx.writeBuffer();
  return new Blob([buffer as unknown as BlobPart], { type: XLSX_MIME_TYPE });
}
