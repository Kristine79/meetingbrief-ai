import { describe, expect, it } from "vitest";

import { isRequestOriginAllowed, parseAllowedOrigins } from "@/lib/server/http/origin";

const URL = "http://localhost:3000/api/analyze";

function makeRequest(headers: Record<string, string> = {}): Request {
  return new Request(URL, { method: "POST", headers });
}

describe("parseAllowedOrigins", () => {
  it("разбирает список через запятую и нормализует origin", () => {
    expect(
      parseAllowedOrigins("https://preview.example, https://other.example/path , мусор"),
    ).toEqual(["https://preview.example", "https://other.example"]);
  });

  it("возвращает пустой список для пустого значения", () => {
    expect(parseAllowedOrigins(undefined)).toEqual([]);
    expect(parseAllowedOrigins("")).toEqual([]);
  });

  it("отбрасывает не-HTTP схемы", () => {
    expect(parseAllowedOrigins("javascript:alert(1), chrome-extension://abc")).toEqual([]);
  });
});

describe("isRequestOriginAllowed", () => {
  it("пропускает запрос без Origin (не браузерный клиент)", () => {
    expect(isRequestOriginAllowed(makeRequest(), undefined)).toBe(true);
  });

  it("пропускает Origin, совпадающий с origin запроса", () => {
    expect(
      isRequestOriginAllowed(makeRequest({ origin: "http://localhost:3000" }), undefined),
    ).toBe(true);
  });

  it("блокирует чужой Origin, включая другой порт и схему", () => {
    expect(isRequestOriginAllowed(makeRequest({ origin: "https://evil.example" }), undefined)).toBe(
      false,
    );
    expect(
      isRequestOriginAllowed(makeRequest({ origin: "http://localhost:3001" }), undefined),
    ).toBe(false);
    expect(
      isRequestOriginAllowed(makeRequest({ origin: "https://localhost:3000" }), undefined),
    ).toBe(false);
  });

  it("блокирует некорректный Origin и Origin: null", () => {
    expect(isRequestOriginAllowed(makeRequest({ origin: "null" }), undefined)).toBe(false);
    expect(isRequestOriginAllowed(makeRequest({ origin: "not an origin" }), undefined)).toBe(false);
    expect(
      isRequestOriginAllowed(makeRequest({ origin: "chrome-extension://abcdef" }), undefined),
    ).toBe(false);
  });

  it("учитывает origin за обратным прокси из x-forwarded-host/proto", () => {
    const request = makeRequest({
      origin: "https://meetingbrief.example",
      "x-forwarded-host": "meetingbrief.example, internal.local",
      "x-forwarded-proto": "https",
    });
    expect(isRequestOriginAllowed(request, undefined)).toBe(true);
  });

  it("не доверяет x-forwarded-host без корректного x-forwarded-proto", () => {
    const withoutProto = makeRequest({
      origin: "https://meetingbrief.example",
      "x-forwarded-host": "meetingbrief.example",
    });
    expect(isRequestOriginAllowed(withoutProto, undefined)).toBe(false);

    const withBadProto = makeRequest({
      origin: "https://meetingbrief.example",
      "x-forwarded-host": "meetingbrief.example",
      "x-forwarded-proto": "javascript",
    });
    expect(isRequestOriginAllowed(withBadProto, undefined)).toBe(false);
  });

  it("пропускает Origin из явного allowlist", () => {
    const request = makeRequest({ origin: "https://preview.example" });
    expect(isRequestOriginAllowed(request, undefined)).toBe(false);
    expect(isRequestOriginAllowed(request, "https://preview.example,https://other.example")).toBe(
      true,
    );
  });
});
