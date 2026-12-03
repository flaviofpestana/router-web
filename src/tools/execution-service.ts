import type { TokenFreeDb } from "../storage/db";
import { IdempotencyStore, stableDigest } from "./idempotency";
import { ReceiptRepository } from "./receipt";

export type ToolExecutionRequest = {
  requestId: string;
  taskId: string;
  turnId: string;
  agentId: string;
  toolName: string;
  args: unknown;
};

export type ToolExecutionResult = {
  result: unknown;
  exitCode?: number;
  sideEffectsPerformed: boolean;
};

export interface ToolExecutor {
  execute(request: ToolExecutionRequest): Promise<ToolExecutionResult>;
}

export class ToolExecutionService {
  private readonly idempotency: IdempotencyStore;
  private readonly receipts: ReceiptRepository;

  constructor(private readonly store: TokenFreeDb, private readonly executor: ToolExecutor) {
    this.idempotency = new IdempotencyStore(store);
    this.receipts = new ReceiptRepository(store);
  }

  async execute(request: ToolExecutionRequest): Promise<{ cached: boolean; result: unknown }> {
    const logicalRequest = {
      taskId: request.taskId,
      turnId: request.turnId,
      agentId: request.agentId,
      toolName: request.toolName,
      args: request.args,
    };
    const acquired = this.idempotency.acquire(request.requestId, logicalRequest);
    if (acquired.state === "cached") return { cached: true, result: acquired.result };

    const now = Date.now();
    this.store.db.query(`
      INSERT OR REPLACE INTO tool_requests(
        request_id, task_id, turn_id, tool_name, args_digest, status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, 'in_progress', ?, ?)
    `).run(
      request.requestId,
      request.taskId,
      request.turnId,
      request.toolName,
      stableDigest(request.args),
      now,
      now,
    );

    const startedAt = Date.now();
    try {
      const executed = await this.executor.execute(request);
      const completedAt = Date.now();
      const result = executed.result;
      this.receipts.save({
        requestId: request.requestId,
        taskId: request.taskId,
        turnId: request.turnId,
        agentId: request.agentId,
        toolName: request.toolName,
        executor: "openclaw",
        startedAt,
        completedAt,
        status: "completed",
        exitCode: executed.exitCode,
        sideEffectsPerformed: executed.sideEffectsPerformed,
      }, result);
      this.idempotency.complete(request.requestId, result);
      this.store.db.query("UPDATE tool_requests SET status='completed', updated_at=? WHERE request_id=?")
        .run(completedAt, request.requestId);
      return { cached: false, result };
    } catch (error) {
      const completedAt = Date.now();
      const result = { error: error instanceof Error ? error.message : String(error) };
      this.receipts.save({
        requestId: request.requestId,
        taskId: request.taskId,
        turnId: request.turnId,
        agentId: request.agentId,
        toolName: request.toolName,
        executor: "openclaw",
        startedAt,
        completedAt,
        status: "failed",
        sideEffectsPerformed: "unknown",
      }, result);
      this.store.db.query("UPDATE tool_requests SET status='failed', updated_at=? WHERE request_id=?")
        .run(completedAt, request.requestId);
      this.store.db.query("UPDATE idempotency_keys SET status='failed', result_json=?, updated_at=? WHERE request_id=?")
        .run(JSON.stringify(result), completedAt, request.requestId);
      throw error;
    }
  }
}
