/**
 * Проверка Origin для браузерных POST-запросов (CSRF defense-in-depth).
 * Запросы без Origin (curl, серверные клиенты) не блокируются: это не
 * аутентификация, а защита от межсайтовых браузерных форм.
 *
 * Разрешены:
 * - origin текущего request.url;
 * - origin из x-forwarded-host/proto (Vercel/обратный прокси);
 * - явный allowlist из env ALLOWED_ORIGINS (через запятую).
 */
function firstHeaderValue(value: string | null): string | null {
  if (!value) return null;
  const first = value.split(",")[0]?.trim();
  return first ? first : null;
}

function toOrigin(value: string): string | null {
  try {
    const url = new URL(value);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    return url.origin;
  } catch {
    return null;
  }
}

export function parseAllowedOrigins(envValue: string | undefined): string[] {
  if (!envValue) return [];
  const origins = new Set<string>();
  for (const entry of envValue.split(",")) {
    const origin = toOrigin(entry.trim());
    if (origin) origins.add(origin);
  }
  return [...origins];
}

export function isRequestOriginAllowed(
  request: Request,
  allowedOriginsEnv: string | undefined = process.env.ALLOWED_ORIGINS,
): boolean {
  const originHeader = request.headers.get("origin");
  // Не браузерный запрос: Origin отсутствует.
  if (!originHeader) return true;

  const requestOrigin = toOrigin(originHeader);
  if (!requestOrigin) return false;

  const allowed = new Set<string>();

  const ownOrigin = toOrigin(request.url);
  if (ownOrigin) allowed.add(ownOrigin);

  const forwardedHost = firstHeaderValue(request.headers.get("x-forwarded-host"));
  const forwardedProto = firstHeaderValue(request.headers.get("x-forwarded-proto"));
  if (forwardedHost && (forwardedProto === "http" || forwardedProto === "https")) {
    const forwardedOrigin = toOrigin(`${forwardedProto}://${forwardedHost}`);
    if (forwardedOrigin) allowed.add(forwardedOrigin);
  }

  for (const origin of parseAllowedOrigins(allowedOriginsEnv)) {
    allowed.add(origin);
  }

  return allowed.has(requestOrigin);
}
