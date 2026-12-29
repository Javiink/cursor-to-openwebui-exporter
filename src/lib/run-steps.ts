import type { RunSteps } from "@/lib/types";

const SKIPPED_EVENTS = new Set(["heartbeat", "interaction_update", "status", "done"]);

/**
 * Collects a finished run's replay: joins text deltas and keeps the last state
 * of each tool call. `interaction_update` repeats the same events in SDK form.
 */
export async function readRunSteps(response: Response): Promise<RunSteps> {
  const events: Record<string, unknown>[] = [];
  const toolCalls = new Map<string, Record<string, unknown>>();
  let complete = false;

  const accept = (block: string) => {
    let type = "message";
    const data: string[] = [];
    for (const line of block.split("\n")) {
      if (line.startsWith("event:")) type = line.slice(6).trim();
      else if (line.startsWith("data:")) data.push(line.slice(5).replace(/^ /, ""));
    }
    if (type === "done") complete = true;
    if (data.length === 0 || SKIPPED_EVENTS.has(type)) return;

    let payload: Record<string, unknown>;
    try {
      payload = JSON.parse(data.join("\n"));
    } catch {
      return;
    }
    const last = events.at(-1);
    if (last?.type === type && typeof last.text === "string" && typeof payload.text === "string") {
      last.text += payload.text;
      return;
    }
    const known = type === "tool_call" ? toolCalls.get(String(payload.callId)) : undefined;
    if (known) {
      Object.assign(known, payload);
      return;
    }
    const event = { type, ...payload };
    events.push(event);
    if (type === "tool_call") toolCalls.set(String(payload.callId), event);
  };

  const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  try {
    while (!complete) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer = (buffer + value).replaceAll("\r\n", "\n");
      let end: number;
      while ((end = buffer.indexOf("\n\n")) !== -1) {
        accept(buffer.slice(0, end));
        buffer = buffer.slice(end + 2);
      }
    }
    if (buffer.trim()) accept(buffer);
  } catch {
    // A replay cut short still holds the steps read so far.
  }
  await reader.cancel().catch(() => {});
  return { complete, events };
}
