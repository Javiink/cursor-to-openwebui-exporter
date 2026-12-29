import { QUOTAS, type CursorOp } from "@/lib/cursor-ops";

/** The limits are shared with the user's other keys and tools, so leave them room. */
const QUOTA_SHARE = 0.8;
const MINUTE = 60_000;
const HOUR = 3_600_000;
const MAX_RATE_LIMIT_HITS = 12;
const MAX_FAILURES = 5;

export type RateLimitWait = { label: string; until: number };

export class CursorApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "CursorApiError";
  }

  /** No later call can succeed either. */
  get fatal(): boolean {
    return this.status === 401 || this.code === "viewer_not_key_owner";
  }
}

class Bucket {
  private sent: number[] = [];
  private perMinute: number;
  private perHour: number;
  blockedUntil = 0;

  constructor(
    readonly label: string,
    perMinute: number,
    perHour: number,
  ) {
    this.perMinute = Math.max(1, Math.floor(perMinute * QUOTA_SHARE));
    this.perHour = Math.max(1, Math.floor(perHour * QUOTA_SHARE));
  }

  /** Takes a slot and returns 0, or returns the timestamp to try again at. */
  take(now: number): number {
    if (this.blockedUntil > now) return this.blockedUntil;
    while (this.sent.length > 0 && this.sent[0] <= now - HOUR) this.sent.shift();
    if (this.sent.length >= this.perHour) return this.sent[this.sent.length - this.perHour] + HOUR;
    const minuteStart = this.sent[this.sent.length - this.perMinute];
    if (minuteStart !== undefined && minuteStart > now - MINUTE) return minuteStart + MINUTE;
    this.sent.push(now);
    return 0;
  }

  block(until: number) {
    this.blockedUntil = Math.max(this.blockedUntil, until);
  }

  /** Teams can have lower limits than the defaults; a 429 says which one applied. */
  learn(limit: number, waitMs: number) {
    const share = Math.max(1, Math.floor(limit * QUOTA_SHARE));
    if (waitMs <= MINUTE) this.perMinute = Math.min(this.perMinute, share);
    else this.perHour = Math.min(this.perHour, share);
  }
}

function numberHeader(headers: Headers, name: string): number | null {
  const value = headers.get(name);
  if (value === null || value.trim() === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function rateLimitWait(headers: Headers, now: number): number | null {
  const seconds = numberHeader(headers, "retry-after");
  if (seconds !== null) return Math.max(0, seconds * 1000);
  const date = Date.parse(headers.get("retry-after") ?? "");
  if (Number.isFinite(date)) return Math.max(0, date - now);
  const reset = numberHeader(headers, "x-ratelimit-reset");
  if (reset !== null) return Math.max(0, reset * 1000 - now);
  return null;
}

function backoff(attempt: number): number {
  const base = Math.min(60_000, 1000 * 2 ** attempt);
  return base / 2 + Math.random() * (base / 2);
}

export function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason);
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal?.reason);
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

async function toError(response: Response): Promise<CursorApiError> {
  const body = (await response.json().catch(() => null)) as {
    code?: string;
    message?: string;
    error?: { code?: string; message?: string } | string;
  } | null;
  const nested = typeof body?.error === "object" ? body.error : null;
  return new CursorApiError(
    response.status,
    nested?.code ?? body?.code ?? `http_${response.status}`,
    nested?.message ?? body?.message ?? `La petición respondió ${response.status}.`,
  );
}

export class CursorClient {
  private buckets = new Map<string, Bucket>();
  private waits = new Map<symbol, RateLimitWait>();

  constructor(private readonly onWait: (longest: RateLimitWait | null) => void = () => {}) {}

  json<T>(op: CursorOp, signal?: AbortSignal): Promise<T> {
    return this.request(op, (response) => response.json() as Promise<T>, signal);
  }

  /**
   * Sends one call, waiting for quota first. `read` runs inside the retry loop,
   * so a connection dropped halfway through a body is retried as well.
   */
  async request<T>(
    op: CursorOp,
    read: (response: Response) => Promise<T>,
    signal?: AbortSignal,
  ): Promise<T> {
    const bucket = this.bucketFor(op);
    let rateLimitHits = 0;
    let failures = 0;

    while (true) {
      await this.waitForSlot(bucket, signal);

      let error: CursorApiError;
      try {
        const response = await fetch("/api/cursor", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(op),
          signal,
        });
        if (response.ok) return await read(response);

        error = await toError(response);
        if (response.status === 429) {
          rateLimitHits += 1;
          if (rateLimitHits > MAX_RATE_LIMIT_HITS) throw error;
          const now = Date.now();
          const announced = rateLimitWait(response.headers, now);
          const limit = numberHeader(response.headers, "x-ratelimit-limit");
          if (announced !== null && limit !== null && limit > 0) bucket.learn(limit, announced);
          bucket.block(now + (announced ?? backoff(rateLimitHits)) + 250 + Math.random() * 750);
          continue;
        }
      } catch (cause) {
        if (signal?.aborted) throw signal.reason;
        if (cause instanceof CursorApiError) throw cause;
        error = new CursorApiError(0, "network_error", "Se cortó la conexión con la aplicación.");
      }

      const transient = error.status === 0 || error.status >= 500 || error.status === 408;
      failures += 1;
      if (!transient || failures >= MAX_FAILURES) throw error;
      await sleep(backoff(failures - 1), signal);
    }
  }

  private bucketFor(op: CursorOp): Bucket {
    const quota = QUOTAS[op.op];
    let bucket = this.buckets.get(quota.bucket);
    if (!bucket) {
      bucket = new Bucket(quota.label, quota.perMinute, quota.perHour);
      this.buckets.set(quota.bucket, bucket);
    }
    return bucket;
  }

  private async waitForSlot(bucket: Bucket, signal?: AbortSignal) {
    signal?.throwIfAborted();
    const token = Symbol(bucket.label);
    try {
      while (true) {
        const until = bucket.take(Date.now());
        if (until === 0) return;
        this.waits.set(token, { label: bucket.label, until });
        this.publishWaits();
        await sleep(Math.max(50, until - Date.now()), signal);
      }
    } finally {
      if (this.waits.delete(token)) this.publishWaits();
    }
  }

  private publishWaits() {
    let longest: RateLimitWait | null = null;
    for (const wait of this.waits.values()) {
      if (!longest || wait.until > longest.until) longest = wait;
    }
    this.onWait(longest);
  }
}
