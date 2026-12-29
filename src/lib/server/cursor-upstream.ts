import type { CursorOp } from "@/lib/cursor-ops";
import { PRIVATE_HEADERS, appError } from "@/lib/server/responses";

const API = "https://api.cursor.com";
const TIMEOUT_MS = 55_000;

const FORWARDED_HEADERS = [
  "retry-after",
  "x-ratelimit-limit",
  "x-ratelimit-remaining",
  "x-ratelimit-reset",
  "x-cursor-stream-retention-seconds",
];

export function apiKey(): string | null {
  return process.env.CLOUD_AGENTS_API_KEY?.trim() || null;
}

function target(op: Exclude<CursorOp, { op: "session" }>): { method: "GET" | "POST"; path: string } {
  const page = (path: string, cursor?: string, extra = "") =>
    `${path}?limit=100${extra}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`;

  switch (op.op) {
    case "agents":
      return { method: "GET", path: page("/v1/agents", op.cursor, "&includeArchived=true") };
    case "projects":
      return { method: "GET", path: page("/v1/projects", op.cursor, "&includeArchived=true") };
    case "projectAgents":
      return { method: "GET", path: page(`/v1/projects/${op.id}/agents`, op.cursor) };
    case "agent":
      return { method: "GET", path: `/v1/agents/${op.id}` };
    case "runs":
      return { method: "GET", path: page(`/v1/agents/${op.id}/runs`, op.cursor) };
    case "run":
      return { method: "GET", path: `/v1/agents/${op.id}/runs/${op.runId}` };
    case "runStream":
      return { method: "GET", path: `/v1/agents/${op.id}/runs/${op.runId}/stream` };
    case "usage":
      return { method: "GET", path: `/v1/agents/${op.id}/usage` };
    case "artifacts":
      return { method: "GET", path: `/v1/agents/${op.id}/artifacts` };
    case "artifactFile":
      return {
        method: "GET",
        path: `/v1/agents/${op.id}/artifacts/download?path=${encodeURIComponent(op.path)}`,
      };
    case "conversation":
      return { method: "GET", path: `/v0/agents/${op.id}/conversation` };
    case "setArchived":
      return {
        method: "POST",
        path: `/v1/${op.target}s/${op.id}/${op.archived ? "archive" : "unarchive"}`,
      };
  }
}

export function requestCursor(
  path: string,
  key: string,
  init: { method?: string; accept?: string; signal?: AbortSignal } = {},
): Promise<Response> {
  const timeout = AbortSignal.timeout(TIMEOUT_MS);
  return fetch(`${API}${path}`, {
    method: init.method ?? "GET",
    headers: {
      authorization: `Basic ${Buffer.from(`${key}:`).toString("base64")}`,
      accept: init.accept ?? "application/json",
    },
    cache: "no-store",
    signal: init.signal ? AbortSignal.any([init.signal, timeout]) : timeout,
  });
}

function relay(upstream: Response, contentType: string): Response {
  const headers = new Headers({ ...PRIVATE_HEADERS, "content-type": contentType });
  for (const name of FORWARDED_HEADERS) {
    const value = upstream.headers.get(name);
    if (value) headers.set(name, value);
  }
  return new Response(upstream.body, { status: upstream.status, headers });
}

/**
 * Makes exactly one Cursor API call and streams the answer back. Retries and
 * rate-limit waits belong to the browser: they can outlast a server request.
 */
export async function forwardToCursor(
  op: Exclude<CursorOp, { op: "session" }>,
  key: string,
  signal: AbortSignal,
): Promise<Response> {
  const { method, path } = target(op);
  try {
    const upstream = await requestCursor(path, key, {
      method,
      signal,
      accept: op.op === "runStream" ? "text/event-stream" : "application/json",
    });
    if (!upstream.ok) return relay(upstream, "application/json");
    if (op.op === "runStream") return relay(upstream, "text/event-stream");
    if (op.op !== "artifactFile") return relay(upstream, "application/json");

    const { url } = (await upstream.json()) as { url?: string };
    if (!url?.startsWith("https://")) {
      return appError(502, "invalid_download_url", "Cursor no devolvió una URL de descarga válida.");
    }
    const file = await fetch(url, {
      cache: "no-store",
      signal: AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)]),
    });
    if (!file.ok) {
      await file.body?.cancel();
      return appError(
        file.status === 404 ? 404 : 502,
        "artifact_download_failed",
        `El almacén de artefactos respondió ${file.status}.`,
      );
    }
    return relay(file, "application/octet-stream");
  } catch (error) {
    if (signal.aborted) return appError(499, "client_cancelled", "Petición cancelada.");
    const timedOut = error instanceof Error && error.name === "TimeoutError";
    return appError(
      timedOut ? 504 : 502,
      timedOut ? "upstream_timeout" : "upstream_unreachable",
      timedOut ? "Cursor tardó demasiado en responder." : "No se pudo conectar con la API de Cursor.",
    );
  }
}
