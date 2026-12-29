import { CursorApiError, type CursorClient } from "@/lib/cursor-client";
import type { CursorOp } from "@/lib/cursor-ops";
import type { ChatKind, CursorAgent, CursorProject, Inventory, InventoryItem } from "@/lib/types";

const PROJECT_AGENT_CAP = 1000;

type PagedOp = Extract<CursorOp, { cursor?: string }>;

/**
 * Reads every page. Only a missing `nextCursor` ends the list: Cursor may send
 * short or empty pages in the middle.
 */
export async function readAllPages<T>(
  client: CursorClient,
  op: PagedOp,
  signal: AbortSignal,
  onPage: (count: number) => void = () => {},
): Promise<T[]> {
  const items: T[] = [];
  const seen = new Set<string>();
  let cursor: string | undefined;
  while (true) {
    const page = await client.json<{ items?: T[]; nextCursor?: string | null }>({ ...op, cursor }, signal);
    items.push(...(page.items ?? []));
    onPage(items.length);
    if (!page.nextCursor) return items;
    if (seen.has(page.nextCursor)) {
      throw new CursorApiError(0, "pagination_loop", "Cursor repitió una página y la lista quedó a medias.");
    }
    seen.add(page.nextCursor);
    cursor = page.nextCursor;
  }
}

function toItem(agent: CursorAgent, kind: ChatKind, project: CursorProject | null): InventoryItem {
  return {
    id: agent.id,
    name: agent.name?.trim() || agent.id,
    kind,
    status: agent.status ?? "UNKNOWN",
    url: agent.url ?? `https://cursor.com/agents/${agent.id}`,
    createdAt: agent.createdAt ?? null,
    updatedAt: agent.updatedAt ?? null,
    archived: agent.status?.toUpperCase() === "ARCHIVED",
    projectId: project?.id ?? null,
    projectName: project ? project.name?.trim() || project.id : null,
  };
}

function reason(error: unknown): string {
  return error instanceof Error ? error.message : "error desconocido";
}

export async function loadInventory(
  client: CursorClient,
  signal: AbortSignal,
  onProgress: (message: string) => void,
): Promise<Inventory> {
  const warnings: string[] = [];
  const byId = new Map<string, InventoryItem>();

  const agents = await readAllPages<CursorAgent>(client, { op: "agents" }, signal, (count) =>
    onProgress(`${count} agentes encontrados`),
  );
  for (const agent of agents) byId.set(agent.id, toItem(agent, "agent", null));

  let projects: CursorProject[] = [];
  try {
    projects = await readAllPages<CursorProject>(client, { op: "projects" }, signal);
  } catch (error) {
    if (signal.aborted || (error instanceof CursorApiError && error.fatal)) throw error;
    warnings.push(`No se pudieron listar los Projects: ${reason(error)}`);
  }

  for (const [index, project] of projects.entries()) {
    onProgress(`Revisando Project ${index + 1} de ${projects.length}`);
    const coordinatorId = project.coordinatorAgentId ?? project.id;
    const coordinator = byId.get(coordinatorId);
    byId.set(
      coordinatorId,
      toItem(
        {
          id: coordinatorId,
          name: project.name ?? coordinator?.name,
          status: coordinator?.status ?? project.status,
          url: coordinator?.url ?? project.url,
          createdAt: coordinator?.createdAt ?? project.createdAt,
          updatedAt: coordinator?.updatedAt ?? project.updatedAt,
        },
        "project-coordinator",
        project,
      ),
    );

    const label = project.name ?? project.id;
    try {
      const workers = await readAllPages<CursorAgent>(client, { op: "projectAgents", id: project.id }, signal);
      if (workers.length >= PROJECT_AGENT_CAP) {
        warnings.push(
          `El Project ${label} llegó al tope de ${PROJECT_AGENT_CAP} agentes que Cursor asocia a un Project. Los más antiguos salen como agentes sueltos.`,
        );
      }
      for (const worker of workers) byId.set(worker.id, toItem(worker, "project-worker", project));
    } catch (error) {
      if (signal.aborted || (error instanceof CursorApiError && error.fatal)) throw error;
      warnings.push(`No se pudieron listar los agentes del Project ${label}: ${reason(error)}`);
    }
  }

  const time = (item: InventoryItem) => Date.parse(item.updatedAt ?? item.createdAt ?? "") || 0;
  return { items: [...byId.values()].sort((a, b) => time(b) - time(a)), warnings };
}
