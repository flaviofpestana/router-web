import { rmSync, readFileSync } from "node:fs";
import { TokenFreeDb } from "../src/storage/db";
import { ToolExecutionService } from "../src/tools/execution-service";
import { OpenClawAgentExecutor } from "../src/tools/openclaw-agent-executor";

const file = "/tmp/token-free-tool-acceptance.txt";
rmSync(file, { force: true });

const db = new TokenFreeDb(`${process.cwd()}/token-free.sqlite`);
const service = new ToolExecutionService(db, new OpenClawAgentExecutor());
const request = {
  requestId: `acceptance-tool-receipt-v3`,
  taskId: "acceptance-task",
  turnId: "acceptance-turn",
  agentId: "Teo",
  toolName: "exec",
  args: {
    node: process.env.TOKEN_FREE_ACCEPTANCE_NODE_ID ?? (() => { throw new Error("TOKEN_FREE_ACCEPTANCE_NODE_ID is required") })(),
    command: `printf 'TOKEN_FREE_SIDE_EFFECT\\n' >> ${file}`,
  },
};

const first = await service.execute(request);
const second = await service.execute(request);
const lines = readFileSync(file, "utf8").trim().split(/\r?\n/).filter(Boolean);
const receipt = db.db.query(`
  SELECT request_id, status, executor, side_effects_performed
  FROM execution_receipts WHERE request_id=?
`).get(request.requestId);

console.log(JSON.stringify({ first, second, file, lines, receipt }, null, 2));
db.close();
