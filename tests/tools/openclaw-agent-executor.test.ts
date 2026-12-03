import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "bun:test";
import { OpenClawAgentExecutor, openClawAgentTimeoutSeconds } from "../../src/tools/openclaw-agent-executor";

const originalAgentTimeout = process.env.ROUTER_WEB_OPENCLAW_AGENT_TIMEOUT_SECONDS;

test("bounds the OpenClaw executor deadline above the continuation minimum", () => {
  delete process.env.ROUTER_WEB_OPENCLAW_AGENT_TIMEOUT_SECONDS;
  expect(openClawAgentTimeoutSeconds()).toBe(720);
  process.env.ROUTER_WEB_OPENCLAW_AGENT_TIMEOUT_SECONDS = "10";
  expect(openClawAgentTimeoutSeconds()).toBe(120);
  process.env.ROUTER_WEB_OPENCLAW_AGENT_TIMEOUT_SECONDS = "9000";
  expect(openClawAgentTimeoutSeconds()).toBe(1_200);
  if (originalAgentTimeout === undefined) delete process.env.ROUTER_WEB_OPENCLAW_AGENT_TIMEOUT_SECONDS;
  else process.env.ROUTER_WEB_OPENCLAW_AGENT_TIMEOUT_SECONDS = originalAgentTimeout;
});

test("rejects outer ok=true when OpenClaw reports failed tool calls", async () => {
  const fake = join(tmpdir(), "token-free-fake-openclaw.js");
  writeFileSync(
    fake,
    'console.log(JSON.stringify({ok:true,final:"[tool error] ambiguous node",toolSummary:{calls:1,tools:["exec"],failures:1}}));\n',
  );

  const executor = new OpenClawAgentExecutor({ openclaw: [process.execPath, fake] });
  await expect(
    executor.execute({
      requestId: "tool-failure-regression-1",
      taskId: "task",
      turnId: "turn",
      agentId: "Teo",
      toolName: "exec",
      args: { command: "echo never-ran", node: "exact-node-id" },
    }),
  ).rejects.toThrow("OpenClaw tool execution failed");
});

test("text-only success is not proof that exec ran", async () => {
  const dir = mkdtempSync(join(tmpdir(), "router-web-exec-proof-"));
  const fake = join(dir, "fake.js");
  try {
    writeFileSync(fake, 'console.log(JSON.stringify({ok:true,final:"Done",toolSummary:{calls:0,tools:[],failures:0}}));');
    const executor = new OpenClawAgentExecutor({ openclaw: [process.execPath, fake] });
    await expect(executor.execute({
      requestId: "unproven", taskId: "task", turnId: "turn", agentId: "agent", toolName: "exec",
      args: { command: "hostname", node: "node-id" },
    })).rejects.toThrow("did not confirm an exec tool call");
    writeFileSync(fake, 'console.log(JSON.stringify({ok:true,final:"host",toolSummary:{calls:1,tools:["exec"],failures:0}}));');
    expect((await executor.execute({
      requestId: "proven", taskId: "task", turnId: "turn", agentId: "agent", toolName: "exec",
      args: { command: "hostname", node: "node-id" },
    })).result).toMatchObject({ output: "host" });
  } finally {
    rmSync(dir, { recursive: true });
  }
});
