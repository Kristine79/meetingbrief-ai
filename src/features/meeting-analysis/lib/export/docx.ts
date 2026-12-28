import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  HeadingLevel,
  LineRuleType,
  Packer,
  PageNumber,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableLayoutType,
  TableRow,
  TextRun,
  VerticalAlign,
  WidthType,
  convertMillimetersToTwip,
} from "docx";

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

export const DOCX_FONT = "Calibri";
export const DOCX_MIME_TYPE =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

const COLORS = {
  ink: "1E2521",
  inkSoft: "48524C",
  muted: "5E675F",
  primary: "1C4A38",
  border: "DDD6C6",
  headerFill: "E8F0EA",
} as const;

const FONT_SIZES = {
  title: 40, // 20 pt
  heading: 28, // 14 pt
  body: 22, // 11 pt
  table: 20, // 10 pt
  small: 17, // 8.5 pt
  footer: 18, // 9 pt
} as const;

// A4: 210 × 297 мм, поля 20 мм.
const PAGE_WIDTH = convertMillimetersToTwip(210);
const PAGE_HEIGHT = convertMillimetersToTwip(297);
const PAGE_MARGIN = convertMillimetersToTwip(20);
const CONTENT_WIDTH = PAGE_WIDTH - PAGE_MARGIN * 2;
const FOOTER_DISTANCE = convertMillimetersToTwip(10);
const COLUMN_WIDTHS = [580, 4200, 2650, CONTENT_WIDTH - 580 - 4200 - 2650];

interface RunOptions {
  size?: number;
  color?: string;
  italics?: boolean;
  bold?: boolean;
}

/** docx не превращает \n внутри TextRun в перенос, поэтому делим текст на строки. */
function runsForText(text: string, options: RunOptions): TextRun[] {
  const lines = stripUnsafeControlChars(text).split(/\r?\n/);
  return lines.map(
    (line, index) =>
      new TextRun({
        ...options,
        text: line,
        ...(index > 0 ? { break: 1 } : {}),
      }),
  );
}

function bodyParagraph(text: string, options?: { italic?: boolean; muted?: boolean }): Paragraph {
  return new Paragraph({
    spacing: { line: 288, lineRule: LineRuleType.AUTO, after: 140 },
    children: runsForText(text, {
      size: FONT_SIZES.body,
      color: options?.muted ? COLORS.muted : COLORS.ink,
      italics: options?.italic,
    }),
  });
}

function sectionHeading(text: string): Paragraph {
  return new Paragraph({
    heading: HeadingLevel.HEADING_2,
    children: [new TextRun({ text, size: FONT_SIZES.heading, bold: true, color: COLORS.primary })],
  });
}

function cellParagraph(
  text: string,
  options?: {
    muted?: boolean;
    italic?: boolean;
    bold?: boolean;
    align?: (typeof AlignmentType)[keyof typeof AlignmentType];
    marker?: boolean;
  },
): Paragraph {
  const runs: TextRun[] = runsForText(text, {
    size: FONT_SIZES.table,
    color: options?.muted ? COLORS.muted : COLORS.ink,
    italics: options?.italic,
    bold: options?.bold,
  });
  if (options?.marker) {
    runs.push(
      new TextRun({
        text: ` (${MANUAL_MARKER})`,
        size: FONT_SIZES.small,
        color: COLORS.muted,
        italics: true,
      }),
    );
  }

  return new Paragraph({
    alignment: options?.align,
    spacing: { line: 276, lineRule: LineRuleType.AUTO, after: 0 },
    children: runs,
  });
}

function tableCell(
  children: Paragraph[],
  width: number,
  options?: { header?: boolean },
): TableCell {
  return new TableCell({
    width: { size: width, type: WidthType.DXA },
    verticalAlign: VerticalAlign.TOP,
    margins: { top: 90, bottom: 90, left: 110, right: 110 },
    shading: options?.header
      ? { type: ShadingType.CLEAR, color: "auto", fill: COLORS.headerFill }
      : undefined,
    children,
  });
}

function taskRow(task: ProtocolTask): TableRow {
  const assigneeText = task.assignee ?? EMPTY_VALUE_EXPORT;
  const deadlineText = task.deadline ?? EMPTY_VALUE_EXPORT;

  return new TableRow({
    cantSplit: true,
    children: [
      tableCell(
        [
          cellParagraph(String(task.number), {
            align: AlignmentType.CENTER,
            muted: true,
          }),
        ],
        COLUMN_WIDTHS[0]!,
      ),
      tableCell([cellParagraph(task.title)], COLUMN_WIDTHS[1]!),
      tableCell(
        [
          cellParagraph(assigneeText, {
            muted: task.assignee === null,
            italic: task.assignee === null,
            marker: task.assigneeManual,
          }),
        ],
        COLUMN_WIDTHS[2]!,
      ),
      tableCell(
        [
          cellParagraph(deadlineText, {
            muted: task.deadline === null,
            italic: task.deadline === null,
            marker: task.deadlineManual,
          }),
        ],
        COLUMN_WIDTHS[3]!,
      ),
    ],
  });
}

function buildTasksTable(tasks: ProtocolTask[]): Table {
  const headerRow = new TableRow({
    tableHeader: true,
    cantSplit: true,
    children: [
      tableCell(
        [cellParagraph("№", { bold: true, align: AlignmentType.CENTER })],
        COLUMN_WIDTHS[0]!,
        {
          header: true,
        },
      ),
      tableCell([cellParagraph("Задача", { bold: true })], COLUMN_WIDTHS[1]!, { header: true }),
      tableCell([cellParagraph("Ответственный", { bold: true })], COLUMN_WIDTHS[2]!, {
        header: true,
      }),
      tableCell([cellParagraph("Срок", { bold: true })], COLUMN_WIDTHS[3]!, { header: true }),
    ],
  });

  return new Table({
    width: { size: CONTENT_WIDTH, type: WidthType.DXA },
    columnWidths: COLUMN_WIDTHS,
    layout: TableLayoutType.FIXED,
    borders: {
      top: { style: BorderStyle.SINGLE, size: 4, color: COLORS.border },
      bottom: { style: BorderStyle.SINGLE, size: 4, color: COLORS.border },
      left: { style: BorderStyle.SINGLE, size: 4, color: COLORS.border },
      right: { style: BorderStyle.SINGLE, size: 4, color: COLORS.border },
      insideHorizontal: { style: BorderStyle.SINGLE, size: 4, color: COLORS.border },
      insideVertical: { style: BorderStyle.SINGLE, size: 4, color: COLORS.border },
    },
    rows: [headerRow, ...tasks.map(taskRow)],
  });
}

function quoteParagraph(task: ProtocolTask): Paragraph {
  return new Paragraph({
    spacing: { line: 288, lineRule: LineRuleType.AUTO, after: 120 },
    children: [
      new TextRun({
        text: `${task.number}. `,
        size: FONT_SIZES.table,
        bold: true,
        color: COLORS.primary,
      }),
      ...runsForText(task.title, { size: FONT_SIZES.table, bold: true, color: COLORS.ink }),
      new TextRun({ text: " — ", size: FONT_SIZES.table, color: COLORS.inkSoft }),
      ...runsForText(`«${task.evidence}»`, {
        size: FONT_SIZES.table,
        italics: true,
        color: COLORS.inkSoft,
      }),
    ],
  });
}

function buildFooter(): Footer {
  return new Footer({
    children: [
      new Paragraph({
        alignment: AlignmentType.RIGHT,
        spacing: { before: 0, after: 0 },
        children: [
          new TextRun({ text: "Страница ", size: FONT_SIZES.footer, color: COLORS.muted }),
          new TextRun({
            children: [PageNumber.CURRENT],
            size: FONT_SIZES.footer,
            color: COLORS.muted,
          }),
          new TextRun({ text: " из ", size: FONT_SIZES.footer, color: COLORS.muted }),
          new TextRun({
            children: [PageNumber.TOTAL_PAGES],
            size: FONT_SIZES.footer,
            color: COLORS.muted,
          }),
        ],
      }),
    ],
  });
}

/** Создаёт редактируемый DOCX-документ протокола (A4, поля 20 мм, Calibri). */
export function createProtocolDocx(protocol: MeetingProtocol): Document {
  const children: (Paragraph | Table)[] = [
    new Paragraph({
      spacing: { before: 0, after: 80, line: 240, lineRule: LineRuleType.AUTO },
      children: [
        new TextRun({
          text: "MEETINGBRIEF AI",
          size: 18,
          bold: true,
          color: COLORS.primary,
          characterSpacing: 30,
        }),
      ],
    }),
    new Paragraph({
      heading: HeadingLevel.HEADING_1,
      children: [
        new TextRun({
          text: "Протокол встречи",
          size: FONT_SIZES.title,
          bold: true,
          color: COLORS.ink,
        }),
      ],
    }),
    new Paragraph({
      spacing: { before: 0, after: 280, line: 276, lineRule: LineRuleType.AUTO },
      border: {
        bottom: { style: BorderStyle.SINGLE, size: 6, color: COLORS.border, space: 10 },
      },
      children: [
        new TextRun({
          text: `Дата формирования отчёта: ${formatReportDate(protocol.generatedAt)}`,
          size: 21,
          color: COLORS.muted,
        }),
      ],
    }),

    sectionHeading("1. Краткое содержание"),
    bodyParagraph(protocol.summary),

    sectionHeading("2. Принятые решения"),
    bodyParagraph(DECISIONS_SECTION_NOTE, { muted: true }),

    sectionHeading("3. Задачи и поручения"),
  ];

  if (protocol.tasks.length > 0) {
    children.push(buildTasksTable(protocol.tasks));
    if (protocol.hasManualEdits) {
      children.push(
        new Paragraph({
          spacing: { before: 120, after: 0, line: 264, lineRule: LineRuleType.AUTO },
          children: runsForText(MANUAL_MARKER_NOTE, {
            size: FONT_SIZES.small,
            italics: true,
            color: COLORS.muted,
          }),
        }),
      );
    }
  } else {
    children.push(bodyParagraph("Задач не найдено.", { muted: true }));
  }

  children.push(sectionHeading("4. Подтверждающие цитаты"));
  if (protocol.tasks.length > 0) {
    for (const task of protocol.tasks) {
      children.push(quoteParagraph(task));
    }
  } else {
    children.push(bodyParagraph("Подтверждающих цитат нет.", { muted: true }));
  }

  return new Document({
    creator: "MeetingBrief AI",
    title: "MeetingBrief AI — Протокол встречи",
    description: "Протокол встречи, сформированный MeetingBrief AI",
    styles: {
      default: {
        document: {
          run: { font: DOCX_FONT, size: FONT_SIZES.body, color: COLORS.ink },
          paragraph: {
            spacing: { line: 288, lineRule: LineRuleType.AUTO, after: 120 },
          },
        },
        heading1: {
          run: { font: DOCX_FONT, size: FONT_SIZES.title, bold: true, color: COLORS.ink },
          paragraph: {
            spacing: { before: 0, after: 100, line: 264, lineRule: LineRuleType.AUTO },
          },
        },
        heading2: {
          run: { font: DOCX_FONT, size: FONT_SIZES.heading, bold: true, color: COLORS.primary },
          paragraph: {
            spacing: { before: 340, after: 120, line: 288, lineRule: LineRuleType.AUTO },
            keepNext: true,
          },
        },
      },
    },
    sections: [
      {
        properties: {
          page: {
            size: { width: PAGE_WIDTH, height: PAGE_HEIGHT },
            margin: {
              top: PAGE_MARGIN,
              right: PAGE_MARGIN,
              bottom: PAGE_MARGIN,
              left: PAGE_MARGIN,
              header: PAGE_MARGIN / 2,
              footer: FOOTER_DISTANCE,
            },
          },
        },
        footers: { default: buildFooter() },
        children,
      },
    ],
  });
}

export async function buildDocxBlob(protocol: MeetingProtocol): Promise<Blob> {
  const doc = createProtocolDocx(protocol);
  return Packer.toBlob(doc);
}
