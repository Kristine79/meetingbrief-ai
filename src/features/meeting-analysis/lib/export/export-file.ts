import { formatProtocolAsMarkdown } from "../markdown";
import { buildExportFilename, type MeetingProtocol } from "../protocol";

export type ExportFormat = "docx" | "pdf" | "xlsx" | "md";

export interface ExportFile {
  filename: string;
  blob: Blob;
}

/**
 * Создаёт файл выбранного формата из единого актуального протокола.
 * Тяжёлые библиотеки (docx, pdf-lib, exceljs) загружаются лениво через dynamic import.
 * Документ и имя файла используют одну и ту же дату формирования.
 */
export async function createExportFile(
  format: ExportFormat,
  protocol: MeetingProtocol,
  generatedAt: Date = new Date(),
): Promise<ExportFile> {
  const exportProtocol: MeetingProtocol = { ...protocol, generatedAt };
  const filename = buildExportFilename(format, generatedAt);

  switch (format) {
    case "docx": {
      const { buildDocxBlob } = await import("./docx");
      return { filename, blob: await buildDocxBlob(exportProtocol) };
    }
    case "pdf": {
      const { buildPdfBlob } = await import("./pdf");
      return { filename, blob: await buildPdfBlob(exportProtocol) };
    }
    case "xlsx": {
      const { buildXlsxBlob } = await import("./xlsx");
      return { filename, blob: await buildXlsxBlob(exportProtocol) };
    }
    case "md": {
      const markdown = formatProtocolAsMarkdown(exportProtocol);
      return {
        filename,
        blob: new Blob([markdown], { type: "text/markdown;charset=utf-8" }),
      };
    }
  }
}
