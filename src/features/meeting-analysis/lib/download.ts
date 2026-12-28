/**
 * Локальная выгрузка файла в браузере. Никаких сетевых запросов:
 * Blob и object URL живут только на устройстве пользователя.
 */
export function downloadBlob(filename: string, blob: Blob): void {
  const objectUrl = URL.createObjectURL(blob);

  try {
    const link = document.createElement("a");
    link.href = objectUrl;
    link.download = filename;
    link.rel = "noopener";
    document.body.appendChild(link);
    link.click();
    link.remove();
  } finally {
    // Даём браузеру время начать загрузку перед освобождением URL.
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1_000);
  }
}

export function downloadTextFile(filename: string, content: string, mimeType: string): void {
  downloadBlob(filename, new Blob([content], { type: mimeType }));
}
