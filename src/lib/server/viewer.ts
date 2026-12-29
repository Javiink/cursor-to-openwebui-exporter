import { requireIdentity } from "../../../cursor/identity";
import { requestCursor } from "@/lib/server/cursor-upstream";
import { PRIVATE_HEADERS, appError } from "@/lib/server/responses";

export type KeyOwner = { userId: number | null; email: string | null };

const OWNER_TTL_MS = 10 * 60_000;
let cachedOwner: { owner: KeyOwner; until: number } | null = null;

async function keyOwner(key: string): Promise<KeyOwner | Response> {
  if (cachedOwner && cachedOwner.until > Date.now()) return cachedOwner.owner;

  let response: Response;
  try {
    response = await requestCursor("/v1/me", key);
  } catch {
    return appError(502, "upstream_unreachable", "No se pudo conectar con la API de Cursor.");
  }
  if (response.status === 401) {
    return appError(401, "invalid_api_key", "Cursor ha rechazado la clave API. Revisa que siga activa.");
  }
  if (!response.ok) {
    const headers = new Headers({ ...PRIVATE_HEADERS, "content-type": "application/json" });
    const retryAfter = response.headers.get("retry-after");
    if (retryAfter) headers.set("retry-after", retryAfter);
    return new Response(response.body, { status: response.status, headers });
  }
  const me = (await response.json()) as { userId?: number; userEmail?: string };
  const owner = { userId: me.userId ?? null, email: me.userEmail?.toLowerCase() ?? null };
  cachedOwner = { owner, until: Date.now() + OWNER_TTL_MS };
  return owner;
}

/**
 * The key reads its owner's private chats, so only that person may use it, even
 * if the app is later shared with a team or guests.
 */
export async function authorizeKeyOwner(request: Request, key: string): Promise<KeyOwner | Response> {
  const viewer = await requireIdentity(request);
  if (viewer instanceof Response) {
    return appError(
      401,
      "viewer_unverified",
      "No se pudo comprobar quién abre la app. Publícala como privada y entra con tu cuenta.",
    );
  }

  const owner = await keyOwner(key);
  if (owner instanceof Response) return owner;

  // Only true on a local server, where whoever runs it already holds the key.
  if (viewer.simulated) return owner;

  const sameUser =
    viewer.kind === "person" &&
    ((owner.userId !== null && viewer.userId === owner.userId) ||
      (owner.email !== null && viewer.emailVerified && viewer.email.toLowerCase() === owner.email));
  if (!sameUser) {
    return appError(
      403,
      "viewer_not_key_owner",
      owner.userId === null && owner.email === null
        ? "La clave configurada es de equipo o de servicio. Usa una clave de usuario para exportar tus chats."
        : "Solo la persona dueña de la clave API puede exportar estos chats.",
    );
  }
  return owner;
}
