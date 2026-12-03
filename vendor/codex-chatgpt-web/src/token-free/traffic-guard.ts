import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { ChatGptWebAdapterError } from "../adapters/chatgpt-web/adapter-error";

// A local minimum pause, not an estimate of the account's upstream reset time.
const PAUSE_MS = 30 * 60_000;

/** Shared by OpenClaw requests in this service. Never retries a submission. */
export class TokenFreeTrafficGuard {
  private tail: Promise<void> = Promise.resolve();
  private until = 0;
  private lastStart = 0;
  private readonly rounds = new Map<string, { count: number; updated: number }>();

  constructor(private readonly path?: string, private readonly spacingMs = 2_000) {}

  pause(now = Date.now()): void {
    this.until = Math.max(this.until, now + PAUSE_MS);
    if (this.path) {
      mkdirSync(dirname(this.path), { recursive: true });
      writeFileSync(this.path, JSON.stringify({ until: this.until }), { mode: 0o600 });
    }
  }

  blocked(now = Date.now()): ChatGptWebAdapterError | undefined {
    if (this.path) {
      try {
        const saved = JSON.parse(readFileSync(this.path, "utf8"));
        if (!Number.isFinite(saved.until)) throw new Error("Invalid pause state");
        this.until = Math.max(this.until, saved.until);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
          return new ChatGptWebAdapterError("Token Free pause state could not be read; inspect it before resuming.", {
            status: 503, errorType: "server_error", code: "token_free_pause_state", retryable: false,
          });
        }
      }
    }
    if (now >= this.until) return;
    return new ChatGptWebAdapterError(
      `Token Free paused after a ChatGPT rate limit until at least ${new Date(this.until).toISOString()}. This local pause does not guarantee that the ChatGPT restriction has expired. No automatic retry was sent.`,
      { status: 429, errorType: "rate_limit_error", code: "token_free_paused", retryable: false },
    );
  }

  async run<T>(signal: AbortSignal | undefined, action: () => Promise<T>, turnKey?: string): Promise<T> {
    const predecessor = this.tail;
    let release!: () => void;
    this.tail = new Promise<void>(resolve => { release = resolve; });
    try {
      await predecessor;
      signal?.throwIfAborted();
      const blocked = this.blocked();
      if (blocked) throw blocked;
      const wait = this.lastStart + this.spacingMs - Date.now();
      if (wait > 0) await delay(wait, undefined, { signal });
      signal?.throwIfAborted();
      const updated = this.blocked();
      if (updated) throw updated;
      if (turnKey) {
        const now = Date.now();
        for (const [key, entry] of this.rounds) {
          if (now - entry.updated > PAUSE_MS) this.rounds.delete(key);
        }
        const count = (this.rounds.get(turnKey)?.count ?? 0) + 1;
        this.rounds.set(turnKey, { count, updated: now });
        if (count > 32) throw new ChatGptWebAdapterError(
          "Token Free stopped this task after 32 request rounds to prevent a tool loop. Review its tool results before continuing.",
          { status: 409, errorType: "invalid_request_error", code: "token_free_round_limit", retryable: false },
        );
      }
      this.lastStart = Date.now();
      return await action();
    } finally { release(); }
  }
}
