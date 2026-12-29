import { hasApiKey } from "@/lib/cursor-api";
import { rejectCrossSiteWrite } from "@/lib/csrf";
import { loadLiveInventory } from "@/lib/inventory";
import { sampleInventory } from "@/lib/sample-data";

export async function POST(request: Request) {
  const blocked = rejectCrossSiteWrite(request);
  if (blocked) return blocked;

  try {
    if (!hasApiKey()) {
      return Response.json(sampleInventory());
    }
    return Response.json(await loadLiveInventory());
  } catch (error) {
    return Response.json(
      {
        error: error instanceof Error ? error.message : "No se pudo cargar el inventario.",
      },
      { status: 502 },
    );
  }
}
