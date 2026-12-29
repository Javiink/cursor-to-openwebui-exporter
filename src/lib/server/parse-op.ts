import type { CursorOp } from "@/lib/cursor-ops";

const ID = /^[A-Za-z0-9_-]{1,120}$/;

function text(value: unknown, max: number): string | null {
  return typeof value === "string" && value.length > 0 && value.length <= max ? value : null;
}

export function parseOp(body: unknown): CursorOp | null {
  if (typeof body !== "object" || body === null) return null;
  const input = body as Record<string, unknown>;
  const cursor = input.cursor === undefined ? undefined : text(input.cursor, 4096);
  if (cursor === null) return null;

  switch (input.op) {
    case "session":
      return { op: "session" };
    case "agents":
    case "projects":
      return { op: input.op, cursor };
  }

  const id = text(input.id, 120);
  if (!id || !ID.test(id)) return null;

  switch (input.op) {
    case "projectAgents":
    case "runs":
      return { op: input.op, id, cursor };
    case "agent":
    case "usage":
    case "artifacts":
    case "conversation":
      return { op: input.op, id };
    case "run":
    case "runStream": {
      const runId = text(input.runId, 120);
      return runId && ID.test(runId) ? { op: input.op, id, runId } : null;
    }
    case "artifactFile": {
      const path = text(input.path, 4096);
      return path ? { op: "artifactFile", id, path } : null;
    }
    case "setArchived":
      if (input.target !== "agent" && input.target !== "project") return null;
      if (typeof input.archived !== "boolean") return null;
      return { op: "setArchived", id, target: input.target, archived: input.archived };
    default:
      return null;
  }
}
