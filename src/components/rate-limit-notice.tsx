"use client";

import { useEffect, useState } from "react";
import type { RateLimitWait } from "@/lib/cursor-client";

function countdown(ms: number): string {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  if (seconds < 60) return `${seconds} s`;
  return `${Math.floor(seconds / 60)} min ${String(seconds % 60).padStart(2, "0")} s`;
}

export function RateLimitNotice({ wait }: { wait: RateLimitWait }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, []);

  return (
    <p role="status" className="text-sm text-muted-foreground tabular-nums">
      Límite de peticiones de Cursor ({wait.label}). Sigue sola en {countdown(wait.until - now)}.
    </p>
  );
}
