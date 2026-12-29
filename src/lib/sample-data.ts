import { conversationToOpenWebUI } from "@/lib/openwebui";
import type { ExportedChat, InventoryItem, InventoryResult } from "@/lib/types";

export const SAMPLE_ITEMS: InventoryItem[] = [
  {
    id: "bc-sample-agent-1",
    name: "Añadir README con instrucciones de arranque",
    kind: "agent",
    status: "IDLE",
    url: "https://cursor.com/agents/bc-sample-agent-1",
    createdAt: "2026-04-13T18:30:00.000Z",
    updatedAt: "2026-04-13T18:45:00.000Z",
    archived: false,
    projectId: null,
    projectName: null,
    repos: ["https://github.com/ejemplo/web-app"],
  },
  {
    id: "bc-sample-project-1",
    name: "Migración de pagos",
    kind: "project-coordinator",
    status: "ACTIVE",
    url: "https://cursor.com/agents/bc-sample-project-1",
    createdAt: "2026-04-12T09:00:00.000Z",
    updatedAt: "2026-04-13T11:20:00.000Z",
    archived: false,
    projectId: "bc-sample-project-1",
    projectName: "Migración de pagos",
    repos: [],
  },
  {
    id: "bc-sample-worker-1",
    name: "Mover reembolsos al nuevo cliente de pagos",
    kind: "project-worker",
    status: "IDLE",
    url: "https://cursor.com/agents/bc-sample-worker-1",
    createdAt: "2026-04-13T18:40:00.000Z",
    updatedAt: "2026-04-13T18:45:00.000Z",
    archived: false,
    projectId: "bc-sample-project-1",
    projectName: "Migración de pagos",
    repos: ["https://github.com/ejemplo/payments"],
  },
];

export function sampleInventory(): InventoryResult {
  return {
    source: "sample",
    items: SAMPLE_ITEMS,
    warnings: [
      "No hay clave de API en este entorno. Se muestran chats de ejemplo para probar la interfaz. Cuando CLOUD_AGENTS_API_KEY esté disponible, el inventario y la exportación usarán tu cuenta real.",
    ],
  };
}

export function sampleExport(item: InventoryItem): ExportedChat {
  const transcripts: Record<string, { type: string; text: string }[]> = {
    "bc-sample-agent-1": [
      { type: "user_message", text: "Añade un README.md con instrucciones de instalación." },
      {
        type: "assistant_message",
        text: "Voy a revisar la estructura del proyecto y crear un README con instalación, uso y configuración.",
      },
      { type: "user_message", text: "Añade también una sección de problemas frecuentes." },
      {
        type: "assistant_message",
        text: "He añadido la sección de problemas frecuentes al README.",
      },
    ],
    "bc-sample-project-1": [
      { type: "user_message", text: "Coordina la migración del checkout al nuevo proveedor de pagos." },
      {
        type: "assistant_message",
        text: "He dividido el trabajo en el cliente de pagos, los reembolsos y las pruebas de checkout.",
      },
    ],
    "bc-sample-worker-1": [
      { type: "user_message", text: "Mueve los reembolsos al nuevo cliente de pagos." },
      {
        type: "assistant_message",
        text: "Los reembolsos usan ahora el cliente nuevo y cubrí el redondeo del total.",
      },
    ],
  };

  const messages = transcripts[item.id] ?? [];
  return {
    id: item.id,
    name: item.name,
    incomplete: false,
    incompleteReason: null,
    openwebui: conversationToOpenWebUI({
      item,
      messages,
      model: "sample",
      footer: `Chat de ejemplo exportado desde Cursor.\n${item.url}`,
    }),
    cursor: {
      sample: true,
      item,
      conversation: { id: item.id, messages },
    },
  };
}
