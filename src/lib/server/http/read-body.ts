export class PayloadTooLargeError extends Error {
  constructor() {
    super("Payload too large");
    this.name = "PayloadTooLargeError";
  }
}

export class InvalidUtf8Error extends Error {
  constructor() {
    super("Invalid UTF-8");
    this.name = "InvalidUtf8Error";
  }
}

/**
 * Читает поток байт, не позволяя превысить лимит. Если поток больше лимита,
 * чтение прерывается и выбрасывается PayloadTooLargeError.
 */
export async function readStreamBytesWithLimit(
  stream: ReadableStream<Uint8Array>,
  maxBytes: number,
): Promise<Uint8Array> {
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;

      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel().catch(() => undefined);
        throw new PayloadTooLargeError();
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const combined = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return combined;
}

export function decodeUtf8Strict(bytes: Uint8Array): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    throw new InvalidUtf8Error();
  }
}

/**
 * Читает тело HTTP-запроса с ограничением по размеру.
 * Content-Length проверяется заранее, но окончательный лимит применяется
 * и к реально прочитанному потоку (заголовку нельзя доверять).
 */
export async function readRequestTextWithLimit(
  request: Request,
  maxBytes: number,
): Promise<string> {
  const contentLengthHeader = request.headers.get("content-length");
  if (contentLengthHeader !== null && /^\d+$/.test(contentLengthHeader.trim())) {
    if (Number(contentLengthHeader.trim()) > maxBytes) {
      throw new PayloadTooLargeError();
    }
  }

  if (!request.body) return "";

  const bytes = await readStreamBytesWithLimit(request.body, maxBytes);
  return decodeUtf8Strict(bytes);
}
