import type { PdfFontBytes } from "./pdf";

/**
 * Шрифт PT Sans (SIL Open Font License 1.1, файл лицензии — public/fonts/OFL.txt).
 * Файлы лежат в static-ассетах самого приложения: без сторонних CDN.
 * Загружаются один раз при первом PDF-экспорте и кешируются в памяти вкладки.
 */
const FONT_URLS = {
  regular: "/fonts/PT_Sans-Web-Regular.ttf",
  bold: "/fonts/PT_Sans-Web-Bold.ttf",
  italic: "/fonts/PT_Sans-Web-Italic.ttf",
} as const;

let cachedFonts: Promise<PdfFontBytes> | null = null;

async function fetchFont(url: string): Promise<Uint8Array> {
  const response = await fetch(url, { cache: "force-cache" });
  if (!response.ok) {
    throw new Error(`Не удалось загрузить шрифт для PDF: ${response.status}`);
  }
  return new Uint8Array(await response.arrayBuffer());
}

export function loadPdfFontBytes(): Promise<PdfFontBytes> {
  if (!cachedFonts) {
    cachedFonts = Promise.all([
      fetchFont(FONT_URLS.regular),
      fetchFont(FONT_URLS.bold),
      fetchFont(FONT_URLS.italic),
    ])
      .then(([regular, bold, italic]) => ({ regular, bold, italic }))
      .catch((error: unknown) => {
        // Не кешируем неудачную загрузку, чтобы следующая попытка могла повториться.
        cachedFonts = null;
        throw error;
      });
  }
  return cachedFonts;
}
