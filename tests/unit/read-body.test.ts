import { describe, expect, it } from "vitest";

import {
  InvalidUtf8Error,
  PayloadTooLargeError,
  decodeUtf8Strict,
  readRequestTextWithLimit,
  readStreamBytesWithLimit,
} from "@/lib/server/http/read-body";

function streamFromChunks(chunks: Uint8Array[]): ReadableStream<Uint8Array> {
  return new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(chunk);
      controller.close();
    },
  });
}

describe("readStreamBytesWithLimit", () => {
  it("собирает поток из нескольких чанков", async () => {
    const encoder = new TextEncoder();
    const bytes = await readStreamBytesWithLimit(
      streamFromChunks([encoder.encode("Привет, "), encoder.encode("мир!")]),
      100,
    );
    expect(new TextDecoder().decode(bytes)).toBe("Привет, мир!");
  });

  it("прерывает чтение, как только поток превышает лимит", async () => {
    const encoder = new TextEncoder();
    const stream = streamFromChunks([
      encoder.encode("1234"),
      encoder.encode("56"),
      encoder.encode("7890"),
    ]);
    await expect(readStreamBytesWithLimit(stream, 5)).rejects.toBeInstanceOf(PayloadTooLargeError);
  });

  it("принимает поток ровно равный лимиту", async () => {
    const bytes = await readStreamBytesWithLimit(streamFromChunks([new Uint8Array(5)]), 5);
    expect(bytes.byteLength).toBe(5);
  });
});

describe("decodeUtf8Strict", () => {
  it("декодирует корректный UTF-8", () => {
    const bytes = new TextEncoder().encode("Встреча");
    expect(decodeUtf8Strict(bytes)).toBe("Встреча");
  });

  it("отклоняет некорректные байты", () => {
    expect(() => decodeUtf8Strict(new Uint8Array([0xff, 0xfe, 0x00]))).toThrow(InvalidUtf8Error);
  });
});

describe("readRequestTextWithLimit", () => {
  it("читает тело запроса в пределах лимита", async () => {
    const request = new Request("http://localhost/api/analyze", {
      method: "POST",
      body: JSON.stringify({ transcript: "тест" }),
    });
    await expect(readRequestTextWithLimit(request, 1_024)).resolves.toBe(
      JSON.stringify({ transcript: "тест" }),
    );
  });

  it("отклоняет тело больше лимита", async () => {
    const request = new Request("http://localhost/api/analyze", {
      method: "POST",
      body: "а".repeat(100),
    });
    await expect(readRequestTextWithLimit(request, 10)).rejects.toBeInstanceOf(
      PayloadTooLargeError,
    );
  });

  it("не доверяет заниженному Content-Length и проверяет реальный поток", async () => {
    const stream = streamFromChunks([
      new TextEncoder().encode("0123456789"),
      new TextEncoder().encode("0123456789"),
    ]);
    const request = new Request("http://localhost/api/analyze", {
      method: "POST",
      body: stream,
      headers: { "content-length": "5" },
      duplex: "half",
    } as RequestInit);
    await expect(readRequestTextWithLimit(request, 12)).rejects.toBeInstanceOf(
      PayloadTooLargeError,
    );
  });

  it("сразу отклоняет запрос с завышенным Content-Length", async () => {
    const request = new Request("http://localhost/api/analyze", {
      method: "POST",
      body: "short",
      headers: { "content-length": "999999" },
    });
    await expect(readRequestTextWithLimit(request, 100)).rejects.toBeInstanceOf(
      PayloadTooLargeError,
    );
  });

  it("возвращает пустую строку для запроса без тела", async () => {
    const request = new Request("http://localhost/api/analyze", { method: "POST" });
    await expect(readRequestTextWithLimit(request, 100)).resolves.toBe("");
  });

  it("отклоняет тело с некорректным UTF-8", async () => {
    const request = new Request("http://localhost/api/analyze", {
      method: "POST",
      body: new Uint8Array([0xff, 0xfe]),
    });
    await expect(readRequestTextWithLimit(request, 100)).rejects.toBeInstanceOf(InvalidUtf8Error);
  });
});
