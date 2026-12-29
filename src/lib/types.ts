export type ChatKind = "agent" | "project-coordinator" | "project-worker";

export type InventoryItem = {
  id: string;
  name: string;
  kind: ChatKind;
  status: string;
  url: string;
  createdAt: string | null;
  updatedAt: string | null;
  archived: boolean;
  projectId: string | null;
  projectName: string | null;
};

export type Inventory = {
  items: InventoryItem[];
  warnings: string[];
};

export type CursorAgent = {
  id: string;
  name?: string;
  status?: string;
  url?: string;
  createdAt?: string;
  updatedAt?: string;
  repos?: { url?: string; startingRef?: string; prUrl?: string }[];
};

export type CursorProject = {
  id: string;
  name?: string;
  status?: string;
  coordinatorAgentId?: string;
  url?: string;
  createdAt?: string;
  updatedAt?: string;
};

export type CursorRun = {
  id: string;
  status: string;
  createdAt: string;
  updatedAt: string;
  durationMs?: number;
  result?: string;
  git?: { branches?: { repoUrl: string; branch?: string; prUrl?: string }[] };
};

export type CursorUsage = {
  totalUsage?: Record<string, number>;
  runs?: { id: string; usage: Record<string, number> }[];
};

export type CursorArtifact = { path: string; sizeBytes: number; updatedAt: string };

export type ConversationMessage = { id?: string; type?: string; text?: string };

export type RunSteps = { complete: boolean; events: Record<string, unknown>[] };

/** A piece of a chat that Cursor did not return, and why. */
export type Gap = { part: string; reason: string };

export type OpenWebUIMessage = {
  id: string;
  parentId: string | null;
  childrenIds: string[];
  role: "user" | "assistant";
  content: string;
  timestamp: number;
  model?: string;
  modelName?: string;
  modelIdx?: number;
  done?: boolean;
};

export type OpenWebUIChat = {
  chat: {
    title: string;
    models: string[];
    history: {
      currentId: string;
      messages: Record<string, OpenWebUIMessage>;
    };
  };
  meta: {
    tags: string[];
    cursor: Record<string, unknown>;
  };
  pinned: boolean;
  archived: boolean;
  folder_id: null;
  created_at: number | null;
  updated_at: number | null;
};

export type ExportedChat = {
  item: InventoryItem;
  openwebui: OpenWebUIChat;
  raw: Record<string, unknown>;
  files: { path: string; blob: Blob }[];
  /** Set when the full conversation is missing. */
  incompleteReason: string | null;
  /** Cursor refused the conversation because the chat is archived. */
  blockedByArchive: boolean;
  gaps: Gap[];
};
