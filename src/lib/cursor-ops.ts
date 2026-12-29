/** Every Cursor API call the browser may ask the server to make. */
export type CursorOp =
  | { op: "session" }
  | { op: "agents"; cursor?: string }
  | { op: "projects"; cursor?: string }
  | { op: "projectAgents"; id: string; cursor?: string }
  | { op: "agent"; id: string }
  | { op: "runs"; id: string; cursor?: string }
  | { op: "run"; id: string; runId: string }
  | { op: "runStream"; id: string; runId: string }
  | { op: "usage"; id: string }
  | { op: "artifacts"; id: string }
  | { op: "artifactFile"; id: string; path: string }
  | { op: "conversation"; id: string }
  | { op: "setArchived"; id: string; target: "agent" | "project"; archived: boolean };

export type OpName = CursorOp["op"];

type Quota = { bucket: string; label: string; perMinute: number; perHour: number };

/**
 * Cursor's documented default limits. They apply per user, not per key, so the
 * client only spends a share of them (see `QUOTA_SHARE`).
 */
export const QUOTAS: Record<OpName, Quota> = {
  session: { bucket: "me", label: "cuenta", perMinute: 60, perHour: 1200 },
  agents: { bucket: "agents", label: "lista de agentes", perMinute: 200, perHour: 4000 },
  projects: { bucket: "projects", label: "lista de Projects", perMinute: 200, perHour: 4000 },
  projectAgents: { bucket: "projects", label: "lista de Projects", perMinute: 200, perHour: 4000 },
  agent: { bucket: "agent", label: "detalle de agentes", perMinute: 300, perHour: 6000 },
  runs: { bucket: "runs", label: "lista de runs", perMinute: 300, perHour: 6000 },
  run: { bucket: "run", label: "detalle de runs", perMinute: 300, perHour: 6000 },
  runStream: { bucket: "runStream", label: "pasos de los runs", perMinute: 20, perHour: 600 },
  usage: { bucket: "usage", label: "uso de tokens", perMinute: 300, perHour: 6000 },
  artifacts: { bucket: "artifacts", label: "lista de artefactos", perMinute: 300, perHour: 6000 },
  artifactFile: { bucket: "artifactFile", label: "descarga de artefactos", perMinute: 300, perHour: 6000 },
  conversation: { bucket: "conversation", label: "conversaciones", perMinute: 300, perHour: 6000 },
  setArchived: { bucket: "setArchived", label: "archivado", perMinute: 100, perHour: 1000 },
};

export type SessionInfo = {
  mode: "live" | "sample";
  account: string | null;
};
