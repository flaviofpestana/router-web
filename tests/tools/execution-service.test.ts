import { expect, test } from "bun:test";
import { TokenFreeDb } from "../../src/storage/db";
import { ToolExecutionService, type ToolExecutor } from "../../src/tools/execution-service";

test("completed tool execution is cached on duplicate request id", async () => {
  const db = new TokenFreeDb(":memory:");
  let executions = 0;
  const executor: ToolExecutor = {
    async execute() {
      executions += 1;
      return { result: { ok: true, executions }, exitCode: 0, sideEffectsPerformed: true };
    },
  };
  const service = new ToolExecutionService(db, executor);
  const request = {
    requestId: "tool-req-1",
    taskId: "task-1",
    turnId: "turn-1",
    agentId: "Teo",
    toolName: "exec",
    args: { command: "echo ok", node: "PC-ATENDIMENTO" },
  };

  const first = await service.execute(request);
  const second = await service.execute(request);

  expect(first.cached).toBe(false);
  expect(second.cached).toBe(true);
  expect(executions).toBe(1);
  const receipt = db.db.query("SELECT status, side_effects_performed FROM execution_receipts WHERE request_id=?").get(request.requestId) as { status: string; side_effects_performed: number };
  expect(receipt).toEqual({ status: "completed", side_effects_performed: 1 });
  db.close();
});

test("failed execution records unknown side effects and blocks a duplicate attempt", async () => {
  const db = new TokenFreeDb(":memory:");
  let effects = 0;
  const executor: ToolExecutor = {
    async execute() {
      effects += 1;
      throw new Error("executor failed");
    },
  };
  const service = new ToolExecutionService(db, executor);
  const request = {
    requestId: "tool-req-failed-1",
    taskId: "task-1",
    turnId: "turn-1",
    agentId: "Teo",
    toolName: "exec",
    args: { command: "echo no", node: "exact-node-id" },
  };

  await expect(service.execute(request)).rejects.toThrow("executor failed");
  const idem = db.db.query(
    "SELECT status FROM idempotency_keys WHERE request_id=?",
  ).get(request.requestId) as { status: string };
  const receipt = db.db.query(
    "SELECT status, side_effects_performed FROM execution_receipts WHERE request_id=?",
  ).get(request.requestId) as { status: string; side_effects_performed: number };

  expect(idem.status).toBe("failed");
  expect(receipt).toEqual({ status: "failed", side_effects_performed: -1 });
  await expect(new ToolExecutionService(db, executor).execute(request))
    .rejects.toMatchObject({ code: "EXECUTOR_OUTCOME_UNKNOWN" });
  expect(effects).toBe(1);
  db.close();
});
