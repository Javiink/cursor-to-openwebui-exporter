import type { SessionInfo } from "@/lib/cursor-ops";
import { rejectCrossSiteWrite } from "@/lib/server/csrf";
import { apiKey, forwardToCursor } from "@/lib/server/cursor-upstream";
import { parseOp } from "@/lib/server/parse-op";
import { PRIVATE_HEADERS, appError } from "@/lib/server/responses";
import { sampleResponse } from "@/lib/server/sample-api";
import { authorizeKeyOwner } from "@/lib/server/viewer";

export const maxDuration = 60;

export async function POST(request: Request) {
  const rejected = rejectCrossSiteWrite(request);
  if (rejected) return rejected;

  const op = parseOp(await request.json().catch(() => null));
  if (!op) return appError(400, "invalid_request", "Petición no válida.");

  const key = apiKey();
  if (!key) return sampleResponse(op);

  const owner = await authorizeKeyOwner(request, key);
  if (owner instanceof Response) return owner;

  if (op.op === "session") {
    const session: SessionInfo = { mode: "live", account: owner.email };
    return Response.json(session, { headers: PRIVATE_HEADERS });
  }
  return forwardToCursor(op, key, request.signal);
}
