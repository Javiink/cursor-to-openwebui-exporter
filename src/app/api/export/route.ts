import { hasApiKey } from "@/lib/cursor-api";
import { rejectCrossSiteWrite } from "@/lib/csrf";
import { exportLiveChat } from "@/lib/export-chat";
import { loadLiveInventory } from "@/lib/inventory";
import { sampleExport, sampleInventory } from "@/lib/sample-data";
import type { ExportEvent } from "@/lib/types";

function encode(event: ExportEvent): Uint8Array {
  return new TextEncoder().encode(`${JSON.stringify(event)}\n`);
}

export async function POST(request: Request) {
  const blocked = rejectCrossSiteWrite(request);
  if (blocked) return blocked;

  let ids: string[] | null = null;
  try {
    const body = (await request.json()) as { ids?: unknown };
    if (Array.isArray(body.ids)) {
      ids = body.ids.filter((id): id is string => typeof id === "string" && id.length > 0);
    }
  } catch {
    ids = null;
  }

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: ExportEvent) => controller.enqueue(encode(event));
      try {
        const inventory = hasApiKey() ? await loadLiveInventory() : sampleInventory();
        const selected = ids
          ? inventory.items.filter((item) => ids.includes(item.id))
          : inventory.items;

        let exported = 0;
        let failed = 0;
        let incomplete = 0;

        for (const [index, item] of selected.entries()) {
          send({
            type: "progress",
            done: index,
            total: selected.length,
            currentId: item.id,
            currentName: item.name,
          });
          try {
            const chat = hasApiKey() ? await exportLiveChat(item) : sampleExport(item);
            if (chat.incomplete) incomplete += 1;
            exported += 1;
            send({ type: "chat", chat });
          } catch (error) {
            failed += 1;
            send({
              type: "error",
              id: item.id,
              name: item.name,
              message: error instanceof Error ? error.message : "No se pudo exportar este chat.",
            });
          }
        }

        send({
          type: "progress",
          done: selected.length,
          total: selected.length,
          currentId: "",
          currentName: "",
        });
        send({ type: "done", exported, failed, incomplete });
      } catch (error) {
        send({
          type: "error",
          id: "inventory",
          name: "Inventario",
          message: error instanceof Error ? error.message : "No se pudo exportar.",
        });
        send({ type: "done", exported: 0, failed: 1, incomplete: 0 });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}
