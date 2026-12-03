import { createHash } from "node:crypto";
import { TokenFreeError } from "../core/errors";
import type { TokenFreeDb } from "../storage/db";

export function stableDigest(value: unknown): string {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

export class IdempotencyStore {
  constructor(private readonly store: TokenFreeDb) {}

  acquire(requestId: string, request: unknown): { state: "new" } | { state: "cached"; result: unknown } {
    const digest = stableDigest(request);
    const transaction = this.store.db.transaction(() => {
      const row = this.store.db.query("SELECT request_digest, status, result_json FROM idempotency_keys WHERE request_id = ?").get(requestId) as
        | { request_digest: string; status: string; result_json: string | null }
        | null;
      if (!row) {
        this.store.db.query("INSERT INTO idempotency_keys(request_id, request_digest, status, updated_at) VALUES (?, ?, 'in_progress', ?)").run(requestId, digest, Date.now());
        return { state: "new" as const };
      }
      if (row.request_digest !== digest) throw new TokenFreeError("EXECUTOR_IDEMPOTENCY_CONFLICT", `Request ID ${requestId} was reused with different arguments`);
      if (row.status === "completed") return { state: "cached" as const, result: row.result_json ? JSON.parse(row.result_json) : null };
      if (row.status === "failed") {
        throw new TokenFreeError("EXECUTOR_OUTCOME_UNKNOWN", `Request ID ${requestId} failed with unverified side effects; reconcile the outcome before any new attempt`);
      }
      throw new TokenFreeError("EXECUTOR_IDEMPOTENCY_IN_PROGRESS", `Request ID ${requestId} is already in progress`);
    });
    return transaction();
  }

  complete(requestId: string, result: unknown): void {
    this.store.db.query("UPDATE idempotency_keys SET status='completed', result_json=?, updated_at=? WHERE request_id=?").run(JSON.stringify(result), Date.now(), requestId);
  }
}
