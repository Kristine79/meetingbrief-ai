import fontkit from "@pdf-lib/fontkit";
import { PDFDocument, rgb, type PDFFont, type PDFPage, type RGB } from "pdf-lib";

import {
  DECISIONS_SECTION_NOTE,
  EMPTY_VALUE_EXPORT,
  MANUAL_MARKER,
  MANUAL_MARKER_NOTE,
  formatReportDate,
  stripUnsafeControlChars,
  type MeetingProtocol,
  type ProtocolTask,
} from "../protocol";
import { loadPdfFontBytes } from "./pdf-fonts";

export const PDF_MIME_TYPE = "application/pdf";

export interface PdfFontBytes {
  regular: Uint8Array;
  bold: Uint8Array;
  italic: Uint8Array;
}

/** A4 в пунктах (210 × 297 мм). */
const PAGE_WIDTH = 595.28;
const PAGE_HEIGHT = 841.89;
/** Поля 20 мм. */
const MARGIN = 56.7;
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN * 2;
/** Дополнительный резерв под колонтитул с номером страницы. */
const FOOTER_RESERVE = 22;
const CONTENT_BOTTOM = MARGIN + FOOTER_RESERVE;

const BODY_SIZE = 11;
const BODY_LINE = 1.3;
const TABLE_FONT_SIZE = 9.5;

function hexToRgb(hex: string): RGB {
  const value = Number.parseInt(hex, 16);
  return rgb(((value >> 16) & 255) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255);
}

const COLORS = {
  ink: hexToRgb("1E2521"),
  inkSoft: hexToRgb("48524C"),
  muted: hexToRgb("5E675F"),
  primary: hexToRgb("1C4A38"),
  border: hexToRgb("DDD6C6"),
  headerFill: hexToRgb("E8F0EA"),
  white: rgb(1, 1, 1),
} as const;

interface PdfFonts {
  regular: PDFFont;
  bold: PDFFont;
  italic: PDFFont;
}

interface CellLine {
  text: string;
  font: PDFFont;
  size: number;
  color: RGB;
}

interface TableColumn {
  width: number;
  align: "left" | "center";
}

const COLUMNS: TableColumn[] = [
  { width: 28, align: "center" },
  { width: 200, align: "left" },
  { width: 128, align: "left" },
  { width: CONTENT_WIDTH - 28 - 200 - 128, align: "left" },
];
const COLUMN_X = COLUMNS.map((_, index) =>
  COLUMNS.slice(0, index).reduce((sum, column) => sum + column.width, MARGIN),
);
const TABLE_PAD_X = 5;
const TABLE_PAD_Y = 4.5;
const TABLE_HEADER_SIZE = 9;
const TABLE_HEADER_LINE = 11.8;

function sanitizePdfText(value: string): string {
  return stripUnsafeControlChars(value).replace(/\r\n?/g, "\n").replace(/\t/g, "  ");
}

/** Переносит текст по словам; слишком длинные слова режет по символам, чтобы не было обрезки. */
export function wrapPdfText(text: string, font: PDFFont, size: number, maxWidth: number): string[] {
  const result: string[] = [];
  const paragraphs = sanitizePdfText(text).split("\n");

  for (const paragraph of paragraphs) {
    const words = paragraph.split(/ +/).filter((word) => word.length > 0);
    if (words.length === 0) {
      result.push("");
      continue;
    }

    let current = "";
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (font.widthOfTextAtSize(candidate, size) <= maxWidth) {
        current = candidate;
        continue;
      }
      if (current) {
        result.push(current);
        current = "";
      }
      if (font.widthOfTextAtSize(word, size) <= maxWidth) {
        current = word;
        continue;
      }
      let chunk = "";
      for (const char of Array.from(word)) {
        if (chunk && font.widthOfTextAtSize(chunk + char, size) > maxWidth) {
          result.push(chunk);
          chunk = char;
        } else {
          chunk += char;
        }
      }
      current = chunk;
    }
    if (current) result.push(current);
  }

  return result.length > 0 ? result : [""];
}

class ProtocolPdfWriter {
  private readonly pages: PDFPage[] = [];
  private page!: PDFPage;
  private y = 0;

  constructor(
    private readonly doc: PDFDocument,
    private readonly fonts: PdfFonts,
  ) {
    this.addPage();
  }

  private addPage(): void {
    this.page = this.doc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
    this.pages.push(this.page);
    this.y = PAGE_HEIGHT - MARGIN;
  }

  private ensureSpace(height: number): void {
    if (this.y - height < CONTENT_BOTTOM) {
      this.addPage();
    }
  }

  private lineHeight(size: number, factor = BODY_LINE): number {
    return size * factor;
  }

  /** Рисует строки с переносом, начиная с x; y — верх следующей строки. */
  private drawLines(
    lines: string[],
    x: number,
    options: { font: PDFFont; size: number; color: RGB; lineHeightFactor?: number },
  ): void {
    const lineHeight = this.lineHeight(options.size, options.lineHeightFactor);
    for (const line of lines) {
      this.ensureSpace(lineHeight);
      if (line.length > 0) {
        this.page.drawText(line, {
          x,
          y: this.y - options.size,
          size: options.size,
          font: options.font,
          color: options.color,
        });
      }
      this.y -= lineHeight;
    }
  }

  private drawParagraph(
    text: string,
    options: {
      font: PDFFont;
      size: number;
      color: RGB;
      x?: number;
      maxWidth?: number;
      lineHeightFactor?: number;
      spaceAfter?: number;
    },
  ): void {
    const x = options.x ?? MARGIN;
    const maxWidth = options.maxWidth ?? CONTENT_WIDTH - (x - MARGIN);
    const lines = wrapPdfText(text, options.font, options.size, maxWidth);
    this.drawLines(lines, x, options);
    if (options.spaceAfter) this.y -= options.spaceAfter;
  }

  private moveDown(amount: number): void {
    this.y -= amount;
  }

  private drawHeaderBlock(protocol: MeetingProtocol): void {
    this.drawLines(["MEETINGBRIEF AI"], MARGIN, {
      font: this.fonts.bold,
      size: 9,
      color: COLORS.primary,
      lineHeightFactor: 1.3,
    });
    this.moveDown(3);
    this.drawLines(["Протокол встречи"], MARGIN, {
      font: this.fonts.bold,
      size: 20,
      color: COLORS.ink,
      lineHeightFactor: 1.15,
    });
    this.moveDown(6);
    this.drawParagraph(`Дата формирования отчёта: ${formatReportDate(protocol.generatedAt)}`, {
      font: this.fonts.regular,
      size: 9.5,
      color: COLORS.muted,
    });
    this.moveDown(8);
    this.page.drawLine({
      start: { x: MARGIN, y: this.y },
      end: { x: MARGIN + CONTENT_WIDTH, y: this.y },
      thickness: 0.75,
      color: COLORS.border,
    });
    this.moveDown(14);
  }

  private drawSectionHeading(title: string, options?: { first?: boolean }): void {
    const lineHeight = this.lineHeight(14, 1.25);
    // Заголовок не должен оставаться один внизу страницы.
    this.ensureSpace(lineHeight + 40);
    if (!options?.first) this.moveDown(14);
    this.drawLines([title], MARGIN, {
      font: this.fonts.bold,
      size: 14,
      color: COLORS.primary,
      lineHeightFactor: 1.25,
    });
    this.moveDown(5);
  }

  private buildCellLines(columnIndex: number, lines: CellLine[]): void {
    const column = COLUMNS[columnIndex]!;
    const top = this.y;
    const maxWidth = column.width - TABLE_PAD_X * 2;
    let lineTop = top - TABLE_PAD_Y;

    for (const line of lines) {
      const lineHeight = line.size * 1.3;
      let x = COLUMN_X[columnIndex]! + TABLE_PAD_X;
      if (column.align === "center") {
        const width = line.font.widthOfTextAtSize(line.text, line.size);
        x = COLUMN_X[columnIndex]! + (column.width - width) / 2;
      } else if (line.font.widthOfTextAtSize(line.text, line.size) > maxWidth) {
        // Страховка: не даём тексту выйти за пределы колонки.
        const chars = Array.from(line.text);
        let clipped = "";
        for (const char of chars) {
          if (line.font.widthOfTextAtSize(clipped + char, line.size) > maxWidth) break;
          clipped += char;
        }
        lineTop -= 0; // no-op для читаемости
        this.page.drawText(clipped, {
          x,
          y: lineTop - line.size,
          size: line.size,
          font: line.font,
          color: line.color,
        });
        lineTop -= lineHeight;
        continue;
      }

      this.page.drawText(line.text, {
        x,
        y: lineTop - line.size,
        size: line.size,
        font: line.font,
        color: line.color,
      });
      lineTop -= lineHeight;
    }
  }

  private drawTableHeader(): void {
    this.ensureSpace(TABLE_HEADER_LINE + TABLE_PAD_Y * 2 + 30);
    const top = this.y;
    const height = TABLE_HEADER_LINE + TABLE_PAD_Y * 2;
    this.page.drawRectangle({
      x: MARGIN,
      y: top - height,
      width: CONTENT_WIDTH,
      height,
      color: COLORS.headerFill,
    });

    const labels = ["№", "Задача", "Ответственный", "Срок"];
    labels.forEach((label, index) => {
      const column = COLUMNS[index]!;
      const width = this.fonts.bold.widthOfTextAtSize(label, TABLE_HEADER_SIZE);
      const x =
        column.align === "center"
          ? COLUMN_X[index]! + (column.width - width) / 2
          : COLUMN_X[index]! + TABLE_PAD_X;
      this.page.drawText(label, {
        x,
        y: top - TABLE_PAD_Y - TABLE_HEADER_SIZE,
        size: TABLE_HEADER_SIZE,
        font: this.fonts.bold,
        color: COLORS.primary,
      });
    });

    this.page.drawLine({
      start: { x: MARGIN, y: top - height },
      end: { x: MARGIN + CONTENT_WIDTH, y: top - height },
      thickness: 0.75,
      color: COLORS.border,
    });
    this.drawColumnSeparators(top, top - height);
    this.y = top - height;
  }

  private drawColumnSeparators(top: number, bottom: number): void {
    for (let index = 1; index < COLUMNS.length; index += 1) {
      const x = COLUMN_X[index]!;
      this.page.drawLine({
        start: { x, y: top },
        end: { x, y: bottom },
        thickness: 0.5,
        color: COLORS.border,
      });
    }
  }

  private valueCellLines(value: string | null, manual: boolean, width: number): CellLine[] {
    const maxWidth = width - TABLE_PAD_X * 2;
    if (value === null) {
      return [
        {
          text: EMPTY_VALUE_EXPORT,
          font: this.fonts.italic,
          size: TABLE_FONT_SIZE,
          color: COLORS.muted,
        },
      ];
    }

    const lines: CellLine[] = wrapPdfText(value, this.fonts.regular, TABLE_FONT_SIZE, maxWidth).map(
      (text) => ({
        text,
        font: this.fonts.regular,
        size: TABLE_FONT_SIZE,
        color: COLORS.ink,
      }),
    );
    if (manual) {
      lines.push({
        text: `(${MANUAL_MARKER})`,
        font: this.fonts.italic,
        size: 8,
        color: COLORS.muted,
      });
    }
    return lines;
  }

  private drawTaskRow(task: ProtocolTask): void {
    const cells: CellLine[][] = [
      [
        {
          text: String(task.number),
          font: this.fonts.regular,
          size: TABLE_FONT_SIZE,
          color: COLORS.muted,
        },
      ],
      wrapPdfText(
        task.title,
        this.fonts.regular,
        TABLE_FONT_SIZE,
        COLUMNS[1]!.width - TABLE_PAD_X * 2,
      ).map((text) => ({
        text,
        font: this.fonts.regular,
        size: TABLE_FONT_SIZE,
        color: COLORS.ink,
      })),
      this.valueCellLines(task.assignee, task.assigneeManual, COLUMNS[2]!.width),
      this.valueCellLines(task.deadline, task.deadlineManual, COLUMNS[3]!.width),
    ];

    const rowHeights = cells.map(
      (lines) => TABLE_PAD_Y * 2 + lines.reduce((sum, line) => sum + line.size * 1.3, 0),
    );
    const rowHeight = Math.max(...rowHeights);

    if (this.y - rowHeight < CONTENT_BOTTOM) {
      this.addPage();
      this.drawTableHeader();
    }

    const top = this.y;
    cells.forEach((lines, index) => {
      this.buildCellLines(index, lines);
    });

    this.page.drawLine({
      start: { x: MARGIN, y: top - rowHeight },
      end: { x: MARGIN + CONTENT_WIDTH, y: top - rowHeight },
      thickness: 0.5,
      color: COLORS.border,
    });
    this.drawColumnSeparators(top, top - rowHeight);
    this.y = top - rowHeight;
  }

  private drawTasksTable(protocol: MeetingProtocol): void {
    this.drawTableHeader();
    for (const task of protocol.tasks) {
      this.drawTaskRow(task);
    }
    if (protocol.hasManualEdits) {
      this.moveDown(6);
      this.drawParagraph(MANUAL_MARKER_NOTE, {
        font: this.fonts.italic,
        size: 8.5,
        color: COLORS.muted,
      });
    }
  }

  private drawQuotes(protocol: MeetingProtocol): void {
    for (const task of protocol.tasks) {
      const titleLines = wrapPdfText(task.title, this.fonts.bold, 10, CONTENT_WIDTH - 16);
      const quoteLines = wrapPdfText(
        `«${task.evidence}»`,
        this.fonts.italic,
        10,
        CONTENT_WIDTH - 30,
      );
      const titleHeight = titleLines.length * 13;
      const quoteHeight = quoteLines.length * 13;
      const blockHeight = titleHeight + quoteHeight + 4;

      const available = PAGE_HEIGHT - MARGIN - CONTENT_BOTTOM;
      if (this.y - blockHeight < CONTENT_BOTTOM && blockHeight <= available) {
        this.addPage();
      }

      this.drawLines(titleLines, MARGIN, {
        font: this.fonts.bold,
        size: 10,
        color: COLORS.ink,
        lineHeightFactor: 1.3,
      });
      this.drawLines(quoteLines, MARGIN + 14, {
        font: this.fonts.italic,
        size: 10,
        color: COLORS.inkSoft,
        lineHeightFactor: 1.3,
      });
      this.y -= 6;
    }
  }

  private drawFooters(): void {
    const total = this.pages.length;
    this.pages.forEach((page, index) => {
      page.drawLine({
        start: { x: MARGIN, y: 44 },
        end: { x: PAGE_WIDTH - MARGIN, y: 44 },
        thickness: 0.5,
        color: COLORS.border,
      });
      page.drawText("MeetingBrief AI · Протокол встречи", {
        x: MARGIN,
        y: 28,
        size: 8,
        font: this.fonts.regular,
        color: COLORS.muted,
      });
      const label = `Страница ${index + 1} из ${total}`;
      const labelWidth = this.fonts.regular.widthOfTextAtSize(label, 8);
      page.drawText(label, {
        x: PAGE_WIDTH - MARGIN - labelWidth,
        y: 28,
        size: 8,
        font: this.fonts.regular,
        color: COLORS.muted,
      });
    });
  }

  render(protocol: MeetingProtocol): void {
    this.drawHeaderBlock(protocol);

    this.drawSectionHeading("1. Краткое содержание", { first: true });
    this.drawParagraph(protocol.summary, {
      font: this.fonts.regular,
      size: BODY_SIZE,
      color: COLORS.ink,
      spaceAfter: 2,
    });

    this.drawSectionHeading("2. Принятые решения");
    this.drawParagraph(DECISIONS_SECTION_NOTE, {
      font: this.fonts.regular,
      size: 10,
      color: COLORS.muted,
      spaceAfter: 2,
    });

    this.drawSectionHeading("3. Задачи и поручения");
    if (protocol.tasks.length > 0) {
      this.drawTasksTable(protocol);
    } else {
      this.drawParagraph("Задач не найдено.", {
        font: this.fonts.italic,
        size: 10,
        color: COLORS.muted,
      });
    }

    this.drawSectionHeading("4. Подтверждающие цитаты");
    if (protocol.tasks.length > 0) {
      this.drawQuotes(protocol);
    } else {
      this.drawParagraph("Подтверждающих цитат нет.", {
        font: this.fonts.italic,
        size: 10,
        color: COLORS.muted,
      });
    }

    this.drawFooters();
  }
}

/**
 * Рендерит протокол в настоящий PDF (A4, встроенный шрифт с кириллицей,
 * выделяемый текст, автоматические переносы страниц и повтор заголовка таблицы).
 */
export async function renderProtocolPdf(
  protocol: MeetingProtocol,
  fontBytes: PdfFontBytes,
): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();
  pdfDoc.registerFontkit(fontkit);

  const fonts: PdfFonts = {
    regular: await pdfDoc.embedFont(fontBytes.regular, { subset: true }),
    bold: await pdfDoc.embedFont(fontBytes.bold, { subset: true }),
    italic: await pdfDoc.embedFont(fontBytes.italic, { subset: true }),
  };

  pdfDoc.setTitle("MeetingBrief AI — Протокол встречи");
  pdfDoc.setAuthor("MeetingBrief AI");
  pdfDoc.setCreator("MeetingBrief AI");
  pdfDoc.setProducer("MeetingBrief AI");
  pdfDoc.setCreationDate(protocol.generatedAt);
  pdfDoc.setModificationDate(protocol.generatedAt);

  const writer = new ProtocolPdfWriter(pdfDoc, fonts);
  writer.render(protocol);
  return pdfDoc.save();
}

export async function buildPdfBlob(protocol: MeetingProtocol): Promise<Blob> {
  const fontBytes = await loadPdfFontBytes();
  const bytes = await renderProtocolPdf(protocol, fontBytes);
  return new Blob([bytes as BlobPart], { type: PDF_MIME_TYPE });
}
