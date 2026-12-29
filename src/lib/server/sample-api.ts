import type { CursorOp, SessionInfo } from "@/lib/cursor-ops";
import { PRIVATE_HEADERS, appError } from "@/lib/server/responses";
import type {
  ConversationMessage,
  CursorAgent,
  CursorArtifact,
  CursorProject,
  CursorRun,
} from "@/lib/types";

const README_AGENT = "bc-sample-readme";
const COORDINATOR = "bc-sample-payments";
const WORKER = "bc-sample-refunds";

const agents: CursorAgent[] = [
  {
    id: README_AGENT,
    name: "Añadir README con instrucciones de arranque",
    status: "ACTIVE",
    url: `https://cursor.com/agents/${README_AGENT}`,
    createdAt: "2026-04-13T18:30:00.000Z",
    updatedAt: "2026-04-13T18:52:00.000Z",
    repos: [{ url: "https://github.com/ejemplo/web-app", startingRef: "main" }],
  },
  {
    id: WORKER,
    name: "Mover reembolsos al nuevo cliente de pagos",
    status: "ARCHIVED",
    url: `https://cursor.com/agents/${WORKER}`,
    createdAt: "2026-04-12T09:10:00.000Z",
    updatedAt: "2026-04-12T09:31:00.000Z",
    repos: [{ url: "https://github.com/ejemplo/payments", startingRef: "main" }],
  },
  {
    id: COORDINATOR,
    name: "Migración de pagos",
    status: "ACTIVE",
    url: `https://cursor.com/agents/${COORDINATOR}`,
    createdAt: "2026-04-12T09:00:00.000Z",
    updatedAt: "2026-04-12T09:40:00.000Z",
    repos: [],
  },
];

const projects: CursorProject[] = [
  {
    id: COORDINATOR,
    name: "Migración de pagos",
    status: "ACTIVE",
    coordinatorAgentId: COORDINATOR,
    url: `https://cursor.com/agents/${COORDINATOR}`,
    createdAt: "2026-04-12T09:00:00.000Z",
    updatedAt: "2026-04-12T09:40:00.000Z",
  },
];

const conversations: Record<string, ConversationMessage[]> = {
  [README_AGENT]: [
    { id: "msg_1", type: "user_message", text: "Añade un README.md con instrucciones de instalación." },
    { id: "msg_2", type: "assistant_message", text: "Voy a revisar la estructura del proyecto." },
    {
      id: "msg_3",
      type: "assistant_message",
      text: "README creado:\n\n```bash\nnpm install\nnpm run dev\n```",
    },
    { id: "msg_4", type: "user_message", text: "Añade también una sección de problemas frecuentes." },
    { id: "msg_5", type: "assistant_message", text: "He añadido la sección de problemas frecuentes." },
  ],
  [COORDINATOR]: [
    { id: "msg_1", type: "user_message", text: "Coordina la migración al nuevo proveedor de pagos." },
    {
      id: "msg_2",
      type: "assistant_message",
      text: "He dividido el trabajo en el cliente de pagos y los reembolsos.",
    },
  ],
  [WORKER]: [
    { id: "msg_1", type: "user_message", text: "Mueve los reembolsos al nuevo cliente de pagos." },
    { id: "msg_2", type: "assistant_message", text: "Los reembolsos usan ahora el cliente nuevo." },
  ],
};

function run(id: string, createdAt: string, minutes: number, result: string): CursorRun {
  const durationMs = minutes * 60_000;
  return {
    id,
    status: "FINISHED",
    createdAt,
    updatedAt: new Date(Date.parse(createdAt) + durationMs).toISOString(),
    durationMs,
    result,
  };
}

const runs: Record<string, CursorRun[]> = {
  [README_AGENT]: [
    run("run-sample-2", "2026-04-13T18:48:00.000Z", 4, "He añadido la sección de problemas frecuentes."),
    run(
      "run-sample-1",
      "2026-04-13T18:30:00.000Z",
      6,
      "README creado:\n\n```bash\nnpm install\nnpm run dev\n```",
    ),
  ],
  [COORDINATOR]: [
    run(
      "run-sample-3",
      "2026-04-12T09:00:00.000Z",
      3,
      "He dividido el trabajo en el cliente de pagos y los reembolsos.",
    ),
  ],
  [WORKER]: [
    run("run-sample-4", "2026-04-12T09:10:00.000Z", 21, "Los reembolsos usan ahora el cliente nuevo."),
  ],
};

const artifacts: Record<string, CursorArtifact[]> = {
  [README_AGENT]: [
    { path: "artifacts/README-preview.txt", sizeBytes: 34, updatedAt: "2026-04-13T18:52:00.000Z" },
  ],
};

const SAMPLE_STREAM = [
  ["thinking", { text: "Primero miro qué hay en el proyecto." }],
  ["tool_call", { callId: "call-1", name: "read_file", status: "running", args: { path: "package.json" } }],
  [
    "tool_call",
    {
      callId: "call-1",
      name: "read_file",
      status: "completed",
      args: { path: "package.json" },
      result: { success: { path: "package.json", totalLines: 24 } },
    },
  ],
  ["done", {}],
] as const;

function json(body: unknown): Response {
  return Response.json(body, { headers: PRIVATE_HEADERS });
}

/** Answers with made-up chats in Cursor's response shapes while no API key is set. */
export function sampleResponse(op: CursorOp): Response {
  if (op.op === "session") {
    const session: SessionInfo = { mode: "sample", account: null };
    return json(session);
  }
  if (op.op === "agents") return json({ items: agents });
  if (op.op === "projects") return json({ items: projects });
  if (op.op === "projectAgents") return json({ items: agents.filter((agent) => agent.id === WORKER) });

  const agent = agents.find((candidate) => candidate.id === op.id);
  if (!agent) return appError(404, "agent_not_found", "Ese chat de ejemplo no existe.");

  switch (op.op) {
    case "agent":
      return json(agent);
    case "runs":
      return json({ items: runs[op.id] });
    case "run":
      return json(runs[op.id].find((candidate) => candidate.id === op.runId) ?? {});
    case "usage":
      return json({
        totalUsage: { inputTokens: 6320, outputTokens: 1450, cacheWriteTokens: 0, cacheReadTokens: 0, totalTokens: 7770 },
        runs: [],
      });
    case "artifacts":
      return json({ items: artifacts[op.id] ?? [] });
    case "artifactFile":
      return new Response("Vista previa del README de ejemplo.", {
        headers: { ...PRIVATE_HEADERS, "content-type": "application/octet-stream" },
      });
    case "conversation":
      return json({ id: op.id, messages: conversations[op.id] });
    case "runStream":
      return new Response(
        SAMPLE_STREAM.map(([event, data]) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`).join(""),
        { headers: { ...PRIVATE_HEADERS, "content-type": "text/event-stream" } },
      );
    case "setArchived":
      return json({ id: op.id });
  }
}
