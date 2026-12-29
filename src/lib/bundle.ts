import JSZip from "jszip";
import type { ExportedChat, OpenWebUIChat } from "@/lib/types";

/** OpenWebUI sends each file as one request and saves all of it or none of it. */
const MAX_PART_BYTES = 20 * 1024 * 1024;

function slug(value: string): string {
  return (
    value
      .normalize("NFD")
      .replace(/\p{M}/gu, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .slice(0, 60)
      .replace(/^-+|-+$/g, "") || "chat"
  );
}

function splitForImport(chats: OpenWebUIChat[]): string[] {
  const encoder = new TextEncoder();
  const parts: string[] = [];
  let current: string[] = [];
  let size = 0;
  for (const chat of chats) {
    const json = JSON.stringify(chat);
    const bytes = encoder.encode(json).length;
    if (current.length > 0 && size + bytes > MAX_PART_BYTES) {
      parts.push(`[${current.join(",\n")}]`);
      current = [];
      size = 0;
    }
    current.push(json);
    size += bytes;
  }
  if (current.length > 0) parts.push(`[${current.join(",\n")}]`);
  return parts;
}

function named(base: string, parts: string[]): { name: string; content: string }[] {
  return parts.map((content, index) => ({
    name: parts.length === 1 ? `${base}.json` : `${base}-${String(index + 1).padStart(2, "0")}.json`,
    content,
  }));
}

export function importFiles(chats: ExportedChat[]) {
  return named("openwebui-import", splitForImport(chats.map((chat) => chat.openwebui)));
}

export function safePath(path: string): string {
  return path
    .split(/[\\/]+/)
    .filter((segment) => segment && segment !== "." && segment !== "..")
    .join("/");
}

export async function buildZip(options: {
  chats: ExportedChat[];
  failures: { id: string; name: string; message: string }[];
  warnings: string[];
  sample: boolean;
}): Promise<Blob> {
  const { chats, failures, warnings, sample } = options;
  const zip = new JSZip();

  for (const file of importFiles(chats)) zip.file(file.name, file.content);

  const projects = new Map<string, ExportedChat[]>();
  for (const chat of chats) {
    const id = chat.item.projectId;
    if (id) projects.set(id, [...(projects.get(id) ?? []), chat]);
  }
  const loose = chats.filter((chat) => !chat.item.projectId);
  if (projects.size > 0 && loose.length > 0) {
    for (const file of named("por-project/sin-project", splitForImport(loose.map((chat) => chat.openwebui)))) {
      zip.file(file.name, file.content);
    }
  }
  for (const [id, members] of projects) {
    const base = `por-project/${slug(members[0].item.projectName ?? id)}-${id.slice(-8)}`;
    for (const file of named(base, splitForImport(members.map((chat) => chat.openwebui)))) {
      zip.file(file.name, file.content);
    }
  }

  for (const chat of chats) {
    const { id, name } = chat.item;
    zip.file(`chats/${slug(name)}-${id}.json`, JSON.stringify([chat.openwebui], null, 2));
    zip.file(`cursor-original/${id}.json`, JSON.stringify(chat.raw, null, 2));
    for (const file of chat.files) zip.file(`artefactos/${id}/${safePath(file.path)}`, file.blob);
  }

  zip.file(
    "manifest.json",
    JSON.stringify(
      {
        exportedAt: new Date().toISOString(),
        source: sample ? "sample" : "cursor",
        totals: {
          exported: chats.length,
          incomplete: chats.filter((chat) => chat.incompleteReason).length,
          failed: failures.length,
        },
        chats: chats.map((chat) => ({
          ...chat.item,
          messages: Object.keys(chat.openwebui.chat.history.messages).length,
          incompleteReason: chat.incompleteReason,
          gaps: chat.gaps,
        })),
        failures,
        warnings,
      },
      null,
      2,
    ),
  );
  return zip.generateAsync({ type: "blob", compression: "DEFLATE" });
}
