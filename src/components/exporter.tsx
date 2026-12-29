"use client";

import { useMemo, useState } from "react";
import JSZip from "jszip";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { ScrollArea } from "@/components/ui/scroll-area";
import type { ExportEvent, ExportedChat, InventoryItem, InventoryResult } from "@/lib/types";

function kindLabel(kind: InventoryItem["kind"]): string {
  if (kind === "project-coordinator") return "Project";
  if (kind === "project-worker") return "Agente de Project";
  return "Agente";
}

function downloadBlob(filename: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export function Exporter() {
  const [inventory, setInventory] = useState<InventoryResult | null>(null);
  const [selected, setSelected] = useState<Record<string, boolean>>({});
  const [query, setQuery] = useState("");
  const [loadingInventory, setLoadingInventory] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState({ done: 0, total: 0, currentName: "" });
  const [exported, setExported] = useState<ExportedChat[]>([]);
  const [failures, setFailures] = useState<{ id: string; name: string; message: string }[]>([]);
  const [summary, setSummary] = useState<string | null>(null);

  const visible = useMemo(() => {
    const items = inventory?.items ?? [];
    const needle = query.trim().toLowerCase();
    if (!needle) return items;
    return items.filter((item) =>
      [item.name, item.id, item.projectName, item.kind, ...item.repos]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(needle)),
    );
  }, [inventory, query]);

  const selectedCount = Object.values(selected).filter(Boolean).length;

  async function loadInventory() {
    setLoadingInventory(true);
    setError(null);
    setSummary(null);
    try {
      const response = await fetch("/api/inventory", { method: "POST" });
      const payload = (await response.json()) as InventoryResult & { error?: string };
      if (!response.ok) {
        throw new Error(payload.error || "No se pudo cargar el inventario.");
      }
      setInventory(payload);
      const next: Record<string, boolean> = {};
      for (const item of payload.items) next[item.id] = true;
      setSelected(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo cargar el inventario.");
    } finally {
      setLoadingInventory(false);
    }
  }

  async function exportSelected() {
    if (!inventory) return;
    const ids = inventory.items.filter((item) => selected[item.id]).map((item) => item.id);
    if (ids.length === 0) {
      setError("Selecciona al menos un chat.");
      return;
    }

    setExporting(true);
    setError(null);
    setExported([]);
    setFailures([]);
    setSummary(null);
    setProgress({ done: 0, total: ids.length, currentName: "" });

    try {
      const response = await fetch("/api/export", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids }),
      });
      if (!response.ok || !response.body) {
        throw new Error("La exportación no pudo empezar.");
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      const chats: ExportedChat[] = [];
      const errors: { id: string; name: string; message: string }[] = [];

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          if (!line.trim()) continue;
          const event = JSON.parse(line) as ExportEvent;
          if (event.type === "progress") {
            setProgress({
              done: event.done,
              total: event.total,
              currentName: event.currentName,
            });
          } else if (event.type === "chat") {
            chats.push(event.chat);
            setExported([...chats]);
          } else if (event.type === "error") {
            errors.push({ id: event.id, name: event.name, message: event.message });
            setFailures([...errors]);
          } else if (event.type === "done") {
            setSummary(
              `Exportados ${event.exported} chats. ${event.incomplete} incompletos. ${event.failed} fallidos.`,
            );
          }
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "La exportación falló.");
    } finally {
      setExporting(false);
    }
  }

  function downloadCombined() {
    const payload = exported.flatMap((chat) => chat.openwebui);
    downloadBlob(
      "openwebui-import.json",
      new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" }),
    );
  }

  async function downloadZip() {
    const zip = new JSZip();
    const combined = exported.flatMap((chat) => chat.openwebui);
    zip.file("openwebui-import.json", JSON.stringify(combined, null, 2));
    zip.file(
      "manifest.json",
      JSON.stringify(
        {
          exportedAt: new Date().toISOString(),
          source: inventory?.source ?? "unknown",
          chats: exported.map((chat) => ({
            id: chat.id,
            name: chat.name,
            incomplete: chat.incomplete,
            incompleteReason: chat.incompleteReason,
          })),
          failures,
        },
        null,
        2,
      ),
    );
    for (const chat of exported) {
      zip.file(`chats/${chat.id}.openwebui.json`, JSON.stringify(chat.openwebui, null, 2));
      zip.file(`raw/${chat.id}.cursor.json`, JSON.stringify(chat.cursor, null, 2));
    }
    const blob = await zip.generateAsync({ type: "blob" });
    downloadBlob("cursor-chats-openwebui.zip", blob);
  }

  const percent = progress.total > 0 ? Math.round((progress.done / progress.total) * 100) : 0;

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-8 sm:px-6">
      <header className="flex flex-col gap-3">
        <p className="text-sm font-medium text-muted-foreground">Cursor → OpenWebUI</p>
        <h1 className="font-heading text-3xl tracking-tight sm:text-4xl">Exportar chats de Cloud Agents</h1>
        <p className="max-w-3xl text-muted-foreground">
          Lista tus agentes y Projects, descarga cada conversación y genera JSON listo para
          Import Chats en OpenWebUI. Cada chat sale también como archivo propio, junto al JSON
          crudo de Cursor.
        </p>
      </header>

      {inventory?.source === "sample" ? (
        <Alert>
          <AlertTitle>Modo de ejemplo</AlertTitle>
          <AlertDescription>
            Esta instancia todavía no tiene `CLOUD_AGENTS_API_KEY`. Puedes recorrer la interfaz
            con chats de muestra. Cuando la clave esté configurada, el inventario y la
            exportación usarán tu cuenta.
          </AlertDescription>
        </Alert>
      ) : null}

      {error ? (
        <Alert variant="destructive">
          <AlertTitle>No se pudo completar la acción</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>1. Inventario</CardTitle>
          <CardDescription>
            Incluye agentes archivados, coordinadores de Projects y los agentes que esos
            coordinadores lanzaron.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div className="flex flex-col gap-3 sm:flex-row">
            <Button onClick={loadInventory} disabled={loadingInventory || exporting}>
              {loadingInventory ? "Cargando inventario…" : "Cargar chats"}
            </Button>
            <Input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Buscar por nombre, id, Project o repositorio"
              disabled={!inventory}
            />
          </div>

          {inventory?.warnings.length ? (
            <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
              {inventory.warnings.map((warning) => (
                <li key={warning}>{warning}</li>
              ))}
            </ul>
          ) : null}

          {!inventory && !loadingInventory ? (
            <p className="text-sm text-muted-foreground">
              Todavía no hay inventario. Pulsa Cargar chats para empezar.
            </p>
          ) : null}

          {inventory && inventory.items.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No hay chats visibles para esta clave. Comprueba que la clave pertenece a la
              cuenta correcta y que tiene acceso a Cloud Agents.
            </p>
          ) : null}

          {inventory && inventory.items.length > 0 ? (
            <>
              <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                <span>{inventory.items.length} chats</span>
                <span>·</span>
                <span>{selectedCount} seleccionados</span>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    const next = { ...selected };
                    for (const item of visible) next[item.id] = true;
                    setSelected(next);
                  }}
                >
                  Seleccionar visibles
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    const next = { ...selected };
                    for (const item of visible) next[item.id] = false;
                    setSelected(next);
                  }}
                >
                  Quitar visibles
                </Button>
              </div>
              <ScrollArea className="h-[28rem] rounded-lg border">
                <ul className="divide-y">
                  {visible.map((item) => (
                    <li key={item.id} className="flex items-start gap-3 px-3 py-3">
                      <Checkbox
                        checked={Boolean(selected[item.id])}
                        onCheckedChange={(checked) =>
                          setSelected((current) => ({ ...current, [item.id]: Boolean(checked) }))
                        }
                        aria-label={`Seleccionar ${item.name}`}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="truncate font-medium">{item.name}</p>
                          <Badge variant="secondary">{kindLabel(item.kind)}</Badge>
                          {item.archived ? <Badge variant="outline">Archivado</Badge> : null}
                        </div>
                        <p className="truncate text-xs text-muted-foreground">
                          {item.projectName ? `${item.projectName} · ` : ""}
                          {item.id}
                        </p>
                      </div>
                    </li>
                  ))}
                </ul>
              </ScrollArea>
            </>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>2. Exportación</CardTitle>
          <CardDescription>
            Cada chat se convierte al formato estándar de OpenWebUI: un array con `chat.history`
            y el árbol de mensajes.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <Button onClick={exportSelected} disabled={!inventory || exporting || selectedCount === 0}>
            {exporting ? "Exportando…" : `Exportar ${selectedCount || ""} chats`.trim()}
          </Button>

          {exporting || progress.total > 0 ? (
            <div className="space-y-2">
              <Progress value={percent} />
              <p className="text-sm text-muted-foreground">
                {progress.done}/{progress.total}
                {progress.currentName ? ` · ${progress.currentName}` : ""}
              </p>
            </div>
          ) : null}

          {summary ? <p className="text-sm">{summary}</p> : null}

          {exported.length === 0 && !exporting ? (
            <p className="text-sm text-muted-foreground">
              Cuando termine la exportación podrás descargar el JSON combinado o un ZIP con un
              archivo por chat.
            </p>
          ) : null}

          {exported.length > 0 ? (
            <div className="flex flex-col gap-3 sm:flex-row">
              <Button onClick={downloadCombined}>Descargar openwebui-import.json</Button>
              <Button variant="outline" onClick={downloadZip}>
                Descargar ZIP por chat
              </Button>
            </div>
          ) : null}

          {exported.some((chat) => chat.incomplete) ? (
            <Alert>
              <AlertTitle>Hay chats incompletos</AlertTitle>
              <AlertDescription>
                Algunos historiales no devolvieron la conversación completa. Esos archivos
                quedan marcados en el manifiesto y no inventan los prompts que faltan.
              </AlertDescription>
            </Alert>
          ) : null}

          {failures.length > 0 ? (
            <ul className="space-y-2 text-sm text-destructive">
              {failures.map((failure) => (
                <li key={failure.id}>
                  {failure.name}: {failure.message}
                </li>
              ))}
            </ul>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}
