import { appError } from "@/lib/server/responses";

export function rejectCrossSiteWrite(request: Request): Response | null {
  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin" && site !== "none") {
    return appError(403, "cross_site", "Esta petición no procede de la propia aplicación.");
  }
  return null;
}
