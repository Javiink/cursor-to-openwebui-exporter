export function rejectCrossSiteWrite(request: Request): Response | null {
  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin" && site !== "none") {
    return Response.json(
      { error: "Esta petición no procede de la propia aplicación." },
      { status: 403 },
    );
  }
  return null;
}
