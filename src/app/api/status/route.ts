import { hasApiKey } from "@/lib/cursor-api";

export async function GET() {
  return Response.json({
    hasApiKey: hasApiKey(),
    mode: hasApiKey() ? "live" : "sample",
  });
}
