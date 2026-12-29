import { cursorFetch, paginateItems } from "@/lib/cursor-api";
import type { ChatKind, InventoryItem, InventoryResult } from "@/lib/types";

type AgentListItem = {
  id: string;
  name?: string;
  status?: string;
  url?: string;
  createdAt?: string;
  updatedAt?: string;
  repos?: { url?: string }[];
};

type AgentDetail = AgentListItem & {
  autoCreatePR?: boolean;
};

type ProjectListItem = {
  id: string;
  name?: string;
  status?: string;
  coordinatorAgentId?: string;
  url?: string;
  createdAt?: string;
  updatedAt?: string;
};

function isArchived(status: string | undefined): boolean {
  return (status ?? "").toUpperCase() === "ARCHIVED";
}

function toItem(
  agent: AgentListItem,
  kind: ChatKind,
  project: ProjectListItem | null,
): InventoryItem {
  return {
    id: agent.id,
    name: agent.name?.trim() || agent.id,
    kind,
    status: agent.status ?? "UNKNOWN",
    url: agent.url ?? `https://cursor.com/agents/${agent.id}`,
    createdAt: agent.createdAt ?? null,
    updatedAt: agent.updatedAt ?? null,
    archived: isArchived(agent.status),
    projectId: project?.id ?? null,
    projectName: project?.name?.trim() || project?.id || null,
    repos: (agent.repos ?? []).map((repo) => repo.url).filter((url): url is string => Boolean(url)),
  };
}

async function loadAgentDetail(id: string): Promise<AgentDetail | null> {
  try {
    return await cursorFetch<AgentDetail>(`/v1/agents/${id}`);
  } catch {
    return null;
  }
}

export async function loadLiveInventory(): Promise<InventoryResult> {
  const warnings: string[] = [];
  const byId = new Map<string, InventoryItem>();

  const agents = await paginateItems<AgentListItem>("/v1/agents?includeArchived=true");
  for (const agent of agents) {
    byId.set(agent.id, toItem(agent, "agent", null));
  }

  let projects: ProjectListItem[] = [];
  try {
    projects = await paginateItems<ProjectListItem>("/v1/projects?includeArchived=true");
  } catch (error) {
    warnings.push(
      `No se pudieron listar los Projects: ${error instanceof Error ? error.message : "error desconocido"}`,
    );
  }

  for (const project of projects) {
    const coordinatorId = project.coordinatorAgentId || project.id;
    const existing = byId.get(coordinatorId);
    const detail = existing?.repos.length ? null : await loadAgentDetail(coordinatorId);
    byId.set(
      coordinatorId,
      toItem(
        {
          id: coordinatorId,
          name: project.name || existing?.name || coordinatorId,
          status: project.status || existing?.status,
          url: project.url || existing?.url,
          createdAt: project.createdAt || existing?.createdAt || undefined,
          updatedAt: project.updatedAt || existing?.updatedAt || undefined,
          repos: detail?.repos ?? existing?.repos.map((url) => ({ url })),
        },
        "project-coordinator",
        project,
      ),
    );

    try {
      const workers = await paginateItems<AgentListItem>(`/v1/projects/${project.id}/agents`);
      if (workers.length >= 1000) {
        warnings.push(
          `El Project ${project.name || project.id} devolvió 1.000 agentes. La API solo expone los 1.000 más recientes de tu coordinador.`,
        );
      }
      for (const worker of workers) {
        const previous = byId.get(worker.id);
        byId.set(
          worker.id,
          toItem(
            {
              ...worker,
              name: worker.name || previous?.name,
              repos: worker.repos ?? previous?.repos.map((url) => ({ url })),
            },
            "project-worker",
            project,
          ),
        );
      }
    } catch (error) {
      warnings.push(
        `No se pudieron listar los agentes del Project ${project.name || project.id}: ${
          error instanceof Error ? error.message : "error desconocido"
        }`,
      );
    }
  }

  const items = [...byId.values()].sort((a, b) => {
    const left = Date.parse(b.updatedAt || b.createdAt || "") || 0;
    const right = Date.parse(a.updatedAt || a.createdAt || "") || 0;
    return left - right;
  });

  return { source: "live", items, warnings };
}
