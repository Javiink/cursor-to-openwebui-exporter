import { CursorApiError, type CursorClient } from "@/lib/cursor-client";
import type { CursorOp } from "@/lib/cursor-ops";
import { readAllPages } from "@/lib/inventory";
import { toOpenWebUI } from "@/lib/openwebui";
import { readRunSteps } from "@/lib/run-steps";
import type {
  ConversationMessage,
  CursorAgent,
  CursorArtifact,
  CursorRun,
  CursorUsage,
  ExportedChat,
  Gap,
  InventoryItem,
  RunSteps,
} from "@/lib/types";

const FINISHED = new Set(["FINISHED", "ERROR", "CANCELLED", "EXPIRED"]);
/** Answers that will not change by trying again. */
const UNAVAILABLE = new Set([400, 403, 404, 409, 410]);

export type ExportOptions = {
  steps: boolean;
  files: boolean;
  /** Unarchive chats that refuse to be read, then archive them again. */
  unarchive: boolean;
};

/** State shared by every chat of one export, to avoid calls known to fail. */
export class ExportSession {
  stepsExpiredBefore = 0;
  usageUnavailable: string | null = null;
  leftUnarchived: InventoryItem[] = [];

  constructor(
    readonly client: CursorClient,
    readonly signal: AbortSignal,
    readonly options: ExportOptions,
  ) {}
}

type Conversation = { id: string; messages?: ConversationMessage[] };

function rethrowIfStopping(error: unknown, session: ExportSession) {
  if (session.signal.aborted) throw session.signal.reason;
  if (error instanceof CursorApiError && error.fatal) throw error;
}

function describe(error: unknown): string {
  if (error instanceof CursorApiError) return `${error.message} (${error.code})`;
  return error instanceof Error ? error.message : "error desconocido";
}

function archiveOp(item: InventoryItem, archived: boolean): CursorOp {
  const ownsProject = item.kind === "project-coordinator" && item.projectId === item.id;
  return { op: "setArchived", id: item.id, target: ownsProject ? "project" : "agent", archived };
}

async function readUnarchived(item: InventoryItem, session: ExportSession): Promise<Conversation> {
  const { client, signal } = session;
  let mayBeUnarchived = true;
  try {
    // Neither archive call takes the abort signal: stopping the export must not
    // leave the chat unarchived.
    await client.json(archiveOp(item, false)).catch((error) => {
      mayBeUnarchived = !(error instanceof CursorApiError && UNAVAILABLE.has(error.status));
      throw error;
    });
    return await client.json<Conversation>({ op: "conversation", id: item.id }, signal);
  } finally {
    if (mayBeUnarchived) {
      await client.json(archiveOp(item, true)).catch(() => session.leftUnarchived.push(item));
    }
  }
}

async function readConversation(item: InventoryItem, session: ExportSession) {
  try {
    const conversation = await session.client.json<Conversation>(
      { op: "conversation", id: item.id },
      session.signal,
    );
    return { conversation, error: null };
  } catch (error) {
    if (!(error instanceof CursorApiError) || !UNAVAILABLE.has(error.status)) throw error;
    if (error.status === 409 && item.archived && session.options.unarchive) {
      try {
        return { conversation: await readUnarchived(item, session), error: null };
      } catch (retryError) {
        rethrowIfStopping(retryError, session);
        return { conversation: null, error };
      }
    }
    return { conversation: null, error };
  }
}

async function readSteps(item: InventoryItem, runs: CursorRun[], session: ExportSession, gaps: Gap[]) {
  const steps: Record<string, RunSteps> = {};
  let expired = 0;
  for (const run of runs) {
    if (!FINISHED.has(run.status)) continue;
    const endedAt = Date.parse(run.updatedAt);
    if (endedAt <= session.stepsExpiredBefore) {
      expired += 1;
      continue;
    }
    try {
      steps[run.id] = await session.client.request(
        { op: "runStream", id: item.id, runId: run.id },
        (response) => {
          const retention = Number(response.headers.get("x-cursor-stream-retention-seconds"));
          if (retention > 0) {
            session.stepsExpiredBefore = Math.max(session.stepsExpiredBefore, Date.now() - retention * 1000);
          }
          return readRunSteps(response);
        },
        session.signal,
      );
      session.signal.throwIfAborted();
      if (!steps[run.id].complete) gaps.push({ part: "pasos", reason: `${run.id}: la lectura se cortó antes del final.` });
    } catch (error) {
      rethrowIfStopping(error, session);
      if (error instanceof CursorApiError && error.status === 410) {
        session.stepsExpiredBefore = Math.max(session.stepsExpiredBefore, endedAt);
        expired += 1;
      } else {
        gaps.push({ part: "pasos", reason: `${run.id}: ${describe(error)}` });
      }
    }
  }
  return { steps, expired };
}

async function readFiles(item: InventoryItem, artifacts: CursorArtifact[], session: ExportSession, gaps: Gap[]) {
  const files: ExportedChat["files"] = [];
  for (const artifact of artifacts) {
    try {
      const blob = await session.client.request(
        { op: "artifactFile", id: item.id, path: artifact.path },
        (response) => response.blob(),
        session.signal,
      );
      files.push({ path: artifact.path, blob });
    } catch (error) {
      rethrowIfStopping(error, session);
      gaps.push({ part: "artefactos", reason: `${artifact.path}: ${describe(error)}` });
    }
  }
  return files;
}

export async function exportChat(item: InventoryItem, session: ExportSession): Promise<ExportedChat> {
  const { client, signal, options } = session;
  const gaps: Gap[] = [];

  /** Reads something the chat can live without, and records why it is missing. */
  const optional = async <T>(part: string, read: Promise<T>): Promise<T | null> => {
    try {
      return await read;
    } catch (error) {
      rethrowIfStopping(error, session);
      gaps.push({ part, reason: describe(error) });
      return null;
    }
  };

  const readUsage = async () => {
    if (session.usageUnavailable) {
      gaps.push({ part: "uso de tokens", reason: session.usageUnavailable });
      return null;
    }
    try {
      return await client.json<CursorUsage>({ op: "usage", id: item.id }, signal);
    } catch (error) {
      if (error instanceof CursorApiError && error.code === "feature_unavailable") {
        session.usageUnavailable = describe(error);
      }
      throw error;
    }
  };

  const { conversation, error: conversationError } = await readConversation(item, session);
  const [agent, runs, usage, artifactList] = await Promise.all([
    optional("detalle", client.json<CursorAgent>({ op: "agent", id: item.id }, signal)),
    optional("runs", readAllPages<CursorRun>(client, { op: "runs", id: item.id }, signal)),
    optional("uso de tokens", readUsage()),
    optional("artefactos", client.json<{ items?: CursorArtifact[] }>({ op: "artifacts", id: item.id }, signal)),
  ]);

  if (conversationError && !runs) throw conversationError;

  if (conversationError && runs) {
    for (const [index, run] of runs.entries()) {
      if (run.result || !FINISHED.has(run.status)) continue;
      const detail = await optional("runs", client.json<CursorRun>({ op: "run", id: item.id, runId: run.id }, signal));
      if (detail) runs[index] = detail;
    }
  }
  if (runs?.some((run) => !FINISHED.has(run.status))) {
    gaps.push({ part: "conversación", reason: "El chat seguía trabajando al exportarlo; lo posterior no está incluido." });
  }

  const artifacts = artifactList?.items ?? [];
  const steps = options.steps && runs ? await readSteps(item, runs, session, gaps) : null;
  const files = options.files ? await readFiles(item, artifacts, session, gaps) : [];

  const incompleteReason = conversationError
    ? `Cursor no devolvió la conversación: ${describe(conversationError)}. Solo están las respuestas finales de cada run.`
    : null;

  const { chat, dates } = toOpenWebUI({
    item,
    messages: conversation ? (conversation.messages ?? []) : null,
    runs: runs ?? [],
    incompleteReason,
    details: {
      agentId: item.id,
      url: item.url,
      kind: item.kind,
      project: item.projectId ? { id: item.projectId, name: item.projectName } : null,
      repos: agent?.repos ?? [],
      branches: runs?.find((run) => run.git)?.git?.branches ?? [],
      usage: usage?.totalUsage ?? null,
      incompleteReason,
    },
  });

  return {
    item,
    openwebui: chat,
    raw: {
      exportedAt: new Date().toISOString(),
      item,
      agent,
      conversation,
      runs,
      usage,
      artifacts,
      steps: steps?.steps ?? null,
      runsWithExpiredSteps: steps?.expired ?? null,
      dates,
      gaps,
    },
    files,
    incompleteReason,
    blockedByArchive: conversationError?.status === 409 && item.archived,
    gaps,
  };
}
