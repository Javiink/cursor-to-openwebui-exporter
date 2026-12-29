const API_BASE = "https://api.cursor.com";

export class CursorApiError extends Error {
  status: number;
  code: string | null;

  constructor(message: string, status: number, code: string | null = null) {
    super(message);
    this.name = "CursorApiError";
    this.status = status;
    this.code = code;
  }
}

function apiKey(): string | null {
  const value = process.env.CLOUD_AGENTS_API_KEY?.trim();
  return value ? value : null;
}

export function hasApiKey(): boolean {
  return apiKey() !== null;
}

function authHeader(key: string): string {
  return `Basic ${Buffer.from(`${key}:`).toString("base64")}`;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function errorMessage(payload: unknown, fallback: string): { message: string; code: string | null } {
  if (!payload || typeof payload !== "object") {
    return { message: fallback, code: null };
  }
  const record = payload as Record<string, unknown>;
  if (record.error && typeof record.error === "object") {
    const nested = record.error as Record<string, unknown>;
    return {
      message: typeof nested.message === "string" ? nested.message : fallback,
      code: typeof nested.code === "string" ? nested.code : null,
    };
  }
  if (typeof record.message === "string") {
    return {
      message: record.message,
      code: typeof record.error === "string" ? record.error : null,
    };
  }
  if (typeof record.error === "string") {
    return { message: record.error, code: record.error };
  }
  return { message: fallback, code: null };
}

export async function cursorFetch<T>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const key = apiKey();
  if (!key) {
    throw new CursorApiError("Falta CLOUD_AGENTS_API_KEY.", 401, "missing_key");
  }

  let attempt = 0;
  while (true) {
    attempt += 1;
    const response = await fetch(`${API_BASE}${path}`, {
      ...init,
      headers: {
        Authorization: authHeader(key),
        Accept: "application/json",
        ...(init.headers ?? {}),
      },
      cache: "no-store",
    });

    if (response.status === 429 && attempt < 6) {
      const retryAfter = Number(response.headers.get("retry-after") ?? "2");
      await sleep(Math.max(1, retryAfter) * 1000);
      continue;
    }

    if (response.status >= 500 && attempt < 4) {
      await sleep(400 * 2 ** (attempt - 1));
      continue;
    }

    const text = await response.text();
    let payload: unknown = null;
    if (text) {
      try {
        payload = JSON.parse(text) as unknown;
      } catch {
        payload = { message: text.slice(0, 400) };
      }
    }

    if (!response.ok) {
      const parsed = errorMessage(payload, `Cursor API ${response.status} en ${path}`);
      throw new CursorApiError(parsed.message, response.status, parsed.code);
    }

    return payload as T;
  }
}

export async function paginateItems<T>(path: string, limit = 100): Promise<T[]> {
  const items: T[] = [];
  let cursor: string | undefined;
  let pages = 0;

  while (pages < 500) {
    pages += 1;
    const params = new URLSearchParams({ limit: String(limit) });
    if (cursor) params.set("cursor", cursor);
    const separator = path.includes("?") ? "&" : "?";
    const page = await cursorFetch<{ items?: T[]; nextCursor?: string }>(
      `${path}${separator}${params.toString()}`,
    );
    if (Array.isArray(page.items)) {
      items.push(...page.items);
    }
    if (!page.nextCursor) break;
    cursor = page.nextCursor;
  }

  return items;
}
