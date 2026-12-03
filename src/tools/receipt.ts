import type { TokenFreeDb } from "../storage/db";
import { stableDigest } from "./idempotency";

export type ExecutionReceipt = {
  requestId: string;
  taskId: string;
  turnId: string;
  agentId: string;
  toolName: string;
  executor: "openclaw";
  startedAt: number;
  completedAt: number;
  status: "completed" | "failed";
  exitCode?: number;
  resultDigest?: string;
  sideEffectsPerformed: boolean | "unknown";
};

export class ReceiptRepository {
  constructor(private readonly store: TokenFreeDb) {}

  save(receipt: ExecutionReceipt, result?: unknown): void {
    const digest = receipt.resultDigest ?? (result === undefined ? null : stableDigest(result));
    this.store.db.query(`
      INSERT OR REPLACE INTO execution_receipts(
        request_id, task_id, turn_id, agent_id, tool_name, executor, started_at, completed_at, status, exit_code, result_digest, side_effects_performed, result_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      receipt.requestId, receipt.taskId, receipt.turnId, receipt.agentId, receipt.toolName, receipt.executor,
      receipt.startedAt, receipt.completedAt, receipt.status, receipt.exitCode ?? null, digest,
      // Existing INTEGER column: 1=yes, 0=no, -1=unknown. Never coerce -1 to a boolean.
      receipt.sideEffectsPerformed === "unknown" ? -1 : receipt.sideEffectsPerformed ? 1 : 0,
      result === undefined ? null : JSON.stringify(result),
    );
  }
}
