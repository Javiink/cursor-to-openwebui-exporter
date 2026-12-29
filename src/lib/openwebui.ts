import type {
  ConversationMessage,
  CursorRun,
  InventoryItem,
  OpenWebUIChat,
  OpenWebUIMessage,
} from "@/lib/types";

const MODEL_ID = "cursor-cloud-agent";
const MODEL_NAME = "Cursor Cloud Agent";

type Block = { role: "user" | "assistant"; texts: string[] };
type Turn = { blocks: Block[]; run: CursorRun | null };

export function unixSeconds(iso: string | null | undefined): number | null {
  const ms = Date.parse(iso ?? "");
  return Number.isFinite(ms) ? Math.floor(ms / 1000) : null;
}

/** One unpaired surrogate or NUL makes the database reject the whole import file. */
function storable(text: string): string {
  return text.toWellFormed().replaceAll("\u0000", "");
}

function tag(value: string): string {
  return storable(value.normalize("NFC").slice(0, 60))
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "_")
    .replace(/^_+|_+$/g, "");
}

/**
 * OpenWebUI expects one reply per prompt, while Cursor returns each progress
 * note as its own message. Consecutive assistant messages become one reply.
 */
function toTurns(messages: ConversationMessage[]): Turn[] {
  const turns: Turn[] = [];
  for (const message of messages) {
    const text = storable(message.text ?? "");
    if (!text.trim()) continue;
    if (message.type === "user_message") {
      turns.push({ blocks: [{ role: "user", texts: [text] }], run: null });
      continue;
    }
    if (message.type !== "assistant_message") continue;
    if (turns.length === 0) turns.push({ blocks: [], run: null });
    const { blocks } = turns[turns.length - 1];
    const last = blocks[blocks.length - 1];
    if (last?.role === "assistant") last.texts.push(text);
    else blocks.push({ role: "assistant", texts: [text] });
  }
  return turns;
}

/**
 * Conversation messages carry no dates; runs do. When there is a run per
 * prompt they pair up in order. Otherwise a run is matched by its final reply.
 */
function matchRuns(turns: Turn[], runs: CursorRun[]) {
  const ordered = [...runs].sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
  if (ordered.length === turns.length) {
    turns.forEach((turn, index) => (turn.run = ordered[index]));
    return;
  }
  let next = 0;
  for (const turn of turns) {
    const replies = new Set(
      turn.blocks.flatMap((block) => (block.role === "assistant" ? block.texts.map((text) => text.trim()) : [])),
    );
    const match = ordered.findIndex(
      (run, index) => index >= next && run.result !== undefined && replies.has(storable(run.result).trim()),
    );
    if (match === -1) continue;
    turn.run = ordered[match];
    next = match + 1;
  }
}

/** Without the conversation, each run's final reply is all that is left. */
function turnsFromRuns(runs: CursorRun[]): Turn[] {
  return [...runs]
    .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt))
    .filter((run) => run.result?.trim())
    .map((run) => ({ blocks: [{ role: "assistant", texts: [storable(run.result!)] }], run }));
}

function runEnd(run: CursorRun): number | null {
  const start = Date.parse(run.createdAt);
  if (run.durationMs !== undefined && Number.isFinite(start)) return Math.floor((start + run.durationMs) / 1000);
  return unixSeconds(run.updatedAt);
}

export type Conversion = {
  chat: OpenWebUIChat;
  /** How many turns got real dates; the rest are only in the right order. */
  dates: { exactTurns: number; totalTurns: number };
};

export function toOpenWebUI(options: {
  item: InventoryItem;
  /** Null when Cursor did not return the conversation. */
  messages: ConversationMessage[] | null;
  runs: CursorRun[];
  incompleteReason: string | null;
  details: Record<string, unknown>;
}): Conversion {
  const { item, runs, incompleteReason, details } = options;
  const turns = options.messages ? toTurns(options.messages) : turnsFromRuns(runs);
  if (options.messages) matchRuns(turns, runs);

  const createdAt = unixSeconds(item.createdAt);
  const messages: Record<string, OpenWebUIMessage> = {};
  let previous: OpenWebUIMessage | null = null;
  let clock = (createdAt ?? unixSeconds(runs.at(-1)?.createdAt) ?? Math.floor(Date.now() / 1000)) - 1;

  const append = (role: Block["role"], content: string, time: number | null) => {
    // OpenWebUI rebuilds the message map by date, so dates must never tie or go back.
    clock = Math.max(clock + 1, time ?? 0);
    const message: OpenWebUIMessage = {
      id: `${item.id}-${Object.keys(messages).length + 1}`,
      parentId: previous?.id ?? null,
      childrenIds: [],
      role,
      content,
      timestamp: clock,
      ...(role === "assistant" ? { model: MODEL_ID, modelName: MODEL_NAME, modelIdx: 0, done: true } : {}),
    };
    previous?.childrenIds.push(message.id);
    messages[message.id] = message;
    previous = message;
  };

  for (const turn of turns) {
    for (const block of turn.blocks) {
      const time = turn.run && (block.role === "user" ? unixSeconds(turn.run.createdAt) : runEnd(turn.run));
      append(block.role, block.texts.join("\n\n"), time);
    }
  }
  if (turns.length === 0) {
    append("assistant", `[Exportación] ${incompleteReason ?? "Este chat no tiene mensajes en Cursor."}`, null);
  }

  const tags = ["cursor"];
  if (item.projectName) tags.push(tag(item.projectName));
  if (incompleteReason) tags.push("cursor_incompleto");

  return {
    chat: {
      chat: {
        title: storable(item.name),
        models: [MODEL_ID],
        history: { currentId: Object.keys(messages).at(-1)!, messages },
      },
      meta: { tags: [...new Set(tags.filter(Boolean))], cursor: details },
      pinned: false,
      archived: item.archived,
      folder_id: null,
      created_at: createdAt,
      updated_at: unixSeconds(item.updatedAt) ?? createdAt,
    },
    dates: { exactTurns: turns.filter((turn) => turn.run).length, totalTurns: turns.length },
  };
}
