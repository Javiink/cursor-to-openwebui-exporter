import type { InventoryItem, OpenWebUIChat, OpenWebUIMessage } from "@/lib/types";

type ConversationMessage = {
  id?: string;
  type?: string;
  text?: string;
};

function unixSeconds(iso: string | null | undefined): number | null {
  if (!iso) return null;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? Math.floor(ms / 1000) : null;
}

function tagify(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 60);
}

function roleFromType(type: string | undefined): "user" | "assistant" | null {
  if (!type) return null;
  if (type === "user_message" || type === "user") return "user";
  if (type === "assistant_message" || type === "assistant") return "assistant";
  return null;
}

export function conversationToOpenWebUI(options: {
  item: InventoryItem;
  messages: ConversationMessage[];
  model?: string | null;
  footer?: string | null;
  incompleteReason?: string | null;
}): OpenWebUIChat[] {
  const { item, messages, model, footer, incompleteReason } = options;
  const created = unixSeconds(item.createdAt);
  const updated = unixSeconds(item.updatedAt);
  const usable = messages
    .map((message, index) => {
      const role = roleFromType(message.type);
      const text = typeof message.text === "string" ? message.text.trim() : "";
      if (!role || !text) return null;
      return {
        id: message.id?.trim() || `${item.id}-msg-${index + 1}`,
        role,
        text,
      };
    })
    .filter((message): message is { id: string; role: "user" | "assistant"; text: string } => message !== null);

  if (usable.length === 0) {
    usable.push({
      id: `${item.id}-missing`,
      role: "assistant",
      text:
        incompleteReason ??
        "No se pudo recuperar el texto de esta conversación desde la API de Cursor.",
    });
  }

  if (footer) {
    usable.push({
      id: `${item.id}-export-note`,
      role: "assistant",
      text: footer,
    });
  }

  const historyMessages: Record<string, OpenWebUIMessage> = {};
  usable.forEach((message, index) => {
    const previous = index > 0 ? usable[index - 1] : null;
    const next = index < usable.length - 1 ? usable[index + 1] : null;
    historyMessages[message.id] = {
      id: message.id,
      parentId: previous?.id ?? null,
      childrenIds: next ? [next.id] : [],
      role: message.role,
      content: message.text,
      timestamp: created ?? undefined,
      model: message.role === "assistant" && model ? model : undefined,
      done: message.role === "assistant" ? true : undefined,
    };
  });

  const tags = ["cursor", "cloud_agent", tagify(item.kind)];
  if (item.projectName) tags.push(tagify(item.projectName));
  if (item.archived) tags.push("archived");

  return [
    {
      chat: {
        title: item.name || item.id,
        models: model ? [model] : [],
        history: {
          currentId: usable[usable.length - 1].id,
          messages: historyMessages,
        },
      },
      meta: { tags: tags.filter(Boolean) },
      pinned: false,
      archived: item.archived,
      folder_id: null,
      created_at: created,
      updated_at: updated,
    },
  ];
}

export function assertOpenWebUIChat(chat: OpenWebUIChat): string | null {
  const messages = chat.chat.history.messages;
  const currentId = chat.chat.history.currentId;
  if (!currentId || !messages[currentId]) {
    return "currentId no apunta a un mensaje existente.";
  }
  for (const message of Object.values(messages)) {
    if (message.parentId && !messages[message.parentId]) {
      return `El mensaje ${message.id} apunta a un padre inexistente.`;
    }
    for (const childId of message.childrenIds) {
      if (!messages[childId]) {
        return `El mensaje ${message.id} apunta a un hijo inexistente.`;
      }
    }
  }
  return null;
}
