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
  repos: string[];
};

export type InventoryResult = {
  source: "live" | "sample";
  items: InventoryItem[];
  warnings: string[];
};

export type OpenWebUIMessage = {
  id: string;
  parentId: string | null;
  childrenIds: string[];
  role: "user" | "assistant";
  content: string;
  timestamp?: number;
  model?: string;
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
  };
  pinned: boolean;
  archived: boolean;
  folder_id: null;
  created_at: number | null;
  updated_at: number | null;
};

export type ExportedChat = {
  id: string;
  name: string;
  incomplete: boolean;
  incompleteReason: string | null;
  openwebui: OpenWebUIChat[];
  cursor: Record<string, unknown>;
};

export type ExportEvent =
  | { type: "progress"; done: number; total: number; currentId: string; currentName: string }
  | { type: "chat"; chat: ExportedChat }
  | { type: "error"; id: string; name: string; message: string }
  | { type: "done"; exported: number; failed: number; incomplete: number };
