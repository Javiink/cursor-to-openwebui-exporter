import { CursorApiError, cursorFetch, paginateItems } from "@/lib/cursor-api";
import { assertOpenWebUIChat, conversationToOpenWebUI } from "@/lib/openwebui";
import type { ExportedChat, InventoryItem } from "@/lib/types";

type ConversationResponse = {
  id?: string;
  messages?: { id?: string; type?: string; text?: string }[];
};

type RunDetail = {
  id: string;
  status?: string;
  createdAt?: string;
  updatedAt?: string;
  result?: string;
  durationMs?: number;
  git?: unknown;
};

async function optionalFetch<T>(path: string): Promise<{ data: T | null; error: string | null }> {
  try {
    return { data: await cursorFetch<T>(path), error: null };
  } catch (error) {
    return {
      data: null,
      error: error instanceof Error ? error.message : "error desconocido",
    };
  }
}

function footerFor(item: InventoryItem, detail: Record<string, unknown> | null): string {
  const lines = [
    "Exportado desde un Cloud Agent de Cursor.",
    `ID: ${item.id}`,
    `URL: ${item.url}`,
  ];
  if (item.projectName) lines.push(`Project: ${item.projectName}`);
  if (item.repos.length) lines.push(`Repos: ${item.repos.join(", ")}`);
  const repos = detail?.repos;
  if (Array.isArray(repos) && repos.length && item.repos.length === 0) {
    const urls = repos
      .map((repo) => (repo && typeof repo === "object" && "url" in repo ? String(repo.url) : ""))
      .filter(Boolean);
    if (urls.length) lines.push(`Repos: ${urls.join(", ")}`);
  }
  return lines.join("\n");
}

export async function exportLiveChat(item: InventoryItem): Promise<ExportedChat> {
  const detail = await optionalFetch<Record<string, unknown>>(`/v1/agents/${item.id}`);
  const runs = await paginateItems<RunDetail>(`/v1/agents/${item.id}/runs`).catch(() => []);
  const runDetails: RunDetail[] = [];
  for (const run of runs) {
    const full = await optionalFetch<RunDetail>(`/v1/agents/${item.id}/runs/${run.id}`);
    runDetails.push(full.data ?? run);
  }

  const usage = await optionalFetch<Record<string, unknown>>(`/v1/agents/${item.id}/usage`);
  const artifacts = await optionalFetch<Record<string, unknown>>(`/v1/agents/${item.id}/artifacts`);

  let conversation: ConversationResponse | null = null;
  let conversationError: string | null = null;
  try {
    conversation = await cursorFetch<ConversationResponse>(`/v0/agents/${item.id}/conversation`);
  } catch (error) {
    conversationError =
      error instanceof CursorApiError
        ? `${error.status}${error.code ? ` ${error.code}` : ""}: ${error.message}`
        : error instanceof Error
          ? error.message
          : "error desconocido";
  }

  const messages = conversation?.messages ?? [];
  let incomplete = false;
  let incompleteReason: string | null = null;
  let reconstructed = messages;

  if (messages.length === 0) {
    incomplete = true;
    const finals = runDetails
      .filter((run) => typeof run.result === "string" && run.result.trim())
      .reverse()
      .map((run, index) => ({
        id: `${item.id}-run-${index + 1}`,
        type: "assistant_message",
        text: run.result as string,
      }));
    reconstructed = finals;
    incompleteReason = conversationError
      ? `La conversación v0 no estuvo disponible (${conversationError}). Se reconstruyó solo con el texto final de cada run; faltan los prompts del usuario.`
      : "La conversación v0 no devolvió mensajes. Se reconstruyó solo con el texto final de cada run; faltan los prompts del usuario.";
  }

  const model =
    typeof detail.data?.originalModelName === "string"
      ? detail.data.originalModelName
      : typeof detail.data?.model === "string"
        ? detail.data.model
        : null;

  const openwebui = conversationToOpenWebUI({
    item: {
      ...item,
      repos:
        item.repos.length > 0
          ? item.repos
          : Array.isArray(detail.data?.repos)
            ? (detail.data?.repos as { url?: string }[])
                .map((repo) => repo.url)
                .filter((url): url is string => Boolean(url))
            : [],
    },
    messages: reconstructed,
    model,
    footer: footerFor(item, detail.data),
    incompleteReason,
  });

  const schemaError = assertOpenWebUIChat(openwebui[0]);
  if (schemaError) {
    throw new Error(`El chat ${item.id} no cumple el formato de OpenWebUI: ${schemaError}`);
  }

  return {
    id: item.id,
    name: item.name,
    incomplete,
    incompleteReason,
    openwebui,
    cursor: {
      item,
      agent: detail.data,
      agentError: detail.error,
      runs: runDetails,
      usage: usage.data,
      usageError: usage.error,
      artifacts: artifacts.data,
      artifactsError: artifacts.error,
      conversation,
      conversationError,
    },
  };
}
