import { expect, test } from "bun:test";
import { HostToolPlanner, selectPlannerToolCandidates } from "../../src/providers/web/host-tool-planner";

const context = { taskId: "task", turnId: "turn-planner", agentId: "teo", privacyClass: "normal" as const };

test("planner catalog preserves constraints and parameter descriptions", () => {
  const parameters = { type: "object", required: ["action"], properties: {
    action: { type: "string", enum: ["list"] },
    recentMinutes: { type: "integer", minimum: 1, maximum: 60, description: "Time window in minutes" },
  } };
  expect(selectPlannerToolCandidates([{ name: "subagents", parameters }], "subagents")[0]?.parameters).toEqual(parameters);
});

test("configuration inspection directs exec to the explicit paired node", async () => {
  const planner = new HostToolPlanner({ model: "test", fetch: async () => { throw Error("unexpected inference"); } });
  const result = await planner.plan({
    input: [{ role: "user", content: "Qual a configuração do node PC-Casa?" }],
    tools: [{ name: "exec", parameters: { type: "object", properties: {
      command: { type: "string" }, node: { type: "string", description: "Paired node" },
      host: { type: "string", enum: ["node", "gateway"] },
    }, required: ["command"] } }],
  }, context);
  const output = result?.output as { output: { arguments: string }[] } | undefined;
  const args = JSON.parse(output?.output[0]?.arguments ?? "{}");
  expect(args).toMatchObject({ node: "PC-CASA", host: "node" });
  expect(args.command).toContain("Win32_OperatingSystem");
  expect(args.command).toContain("Win32_Processor");
  expect(args.command).toContain("ConvertTo-Json -Compress");
  expect(args.command).not.toContain("systeminfo");
});

test.each([
  ["PC-CASA", "Windows/PowerShell", "Get-CimInstance Win32_OperatingSystem"],
  ["PC-ATENDIMENTO", "Linux/WSL2 with bash", "lscpu"],
])("planner sends the shell and compatible diagnostic for %s", async (node, platform, command) => {
  let prompt = "";
  const planner = new HostToolPlanner({
    model: "test",
    fetch: async (_url, init) => {
      prompt = JSON.parse(String(init?.body)).prompt;
      return Response.json({ response: '{"name":"none","arguments":{}}' });
    },
  });
  await planner.plan({
    input: [{ role: "user", content: `Consulte o node ${node}.` }],
    tools: [{ name: "exec" }],
  }, context);
  expect(prompt).toContain(`Target platform: ${platform}`);
  expect(prompt).toContain(command);
});
const tools = [
  {
    type: "function", name: "exec", description: "Execute a shell command",
    parameters: { type: "object", properties: { command: { type: "string" } }, required: ["command"] },
  },
  {
    type: "function", name: "read", description: "Read a file",
    parameters: { type: "object", properties: { path: { type: "string" } }, required: ["path"] },
  },
  {
    type: "function", name: "web_search", description: "Search the web",
    parameters: { type: "object", properties: { query: { type: "string" } }, required: ["query"] },
  },
];

test("planner candidate selection prioritizes exec for command intent", () => {
  const candidates = selectPlannerToolCandidates(tools, "user: executar uname -r");
  expect(candidates[0]?.name).toBe("exec");
});

test("earlier requests cannot trigger a new machine inspection after a greeting", async () => {
  let sentPrompt = "";
  const planner = new HostToolPlanner({
    model: "qwen3.5:4b",
    fetch: (async (_url: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]) => {
      sentPrompt = String((JSON.parse(String(init?.body)) as { prompt: string }).prompt);
      return Response.json({ response: '{"name":"none","arguments":{}}' });
    }) as typeof fetch,
  });
  const result = await planner.plan({
    input: [
      { role: "user", content: "Qual a configuração dessa máquina? Verifique CPU e RAM." },
      { role: "assistant", content: "Vou verificar o hardware." },
      { role: "user", content: "Oi" },
    ],
    tools,
  }, context);
  expect(result).toBeUndefined();
  expect(sentPrompt).toContain("user: Oi");
  expect(sentPrompt).not.toContain("configuração dessa máquina");
});

test("prior tool results cannot satisfy a different new user request", async () => {
  let sentPrompt = "";
  const planner = new HostToolPlanner({
    model: "qwen3.5:4b",
    fetch: (async (_url: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]) => {
      sentPrompt = String((JSON.parse(String(init?.body)) as { prompt: string }).prompt);
      return Response.json({ response: '{"name":"none","arguments":{}}' });
    }) as typeof fetch,
  });
  await planner.plan({
    input: [
      { role: "user", content: "Execute hostname" },
      { type: "function_call", call_id: "old", name: "exec", arguments: '{"command":"hostname"}' },
      { type: "function_call_output", call_id: "old", output: "OLD-HOST" },
      { role: "user", content: "Busque notícias de tecnologia" },
    ],
    tools,
  }, context);
  expect(sentPrompt).toContain("Busque notícias de tecnologia");
  expect(sentPrompt).not.toContain("OLD-HOST");
});

test("ordinary terminal request prefers process exec over interactive terminal", () => {
  const candidates = selectPlannerToolCandidates([
    { type: "function", name: "terminal", description: "Use an existing interactive terminal session" },
    ...tools,
  ], "user: verifique pelo terminal o hostname deste computador");
  expect(candidates[0]?.name).toBe("exec");
  expect(candidates.some((candidate) => candidate.name === "terminal")).toBe(false);
});

test("natural-language hostname inspection generates an actual exec call", async () => {
  const planner = new HostToolPlanner({
    model: "qwen3.5:4b",
    fetch: (async () => { throw new Error("must not call local planner"); }) as unknown as typeof fetch,
  });
  const result = await planner.plan({
    input: [{ role: "user", content: "Verifique pelo terminal o hostname deste computador e diga o resultado real." }],
    tools,
  }, context);
  const output = (result?.output as { output?: Array<{ name?: string; arguments?: string }> })?.output;
  expect(output?.[0]?.name).toBe("exec");
  expect(JSON.parse(output?.[0]?.arguments ?? "{}")).toEqual({ command: "hostname" });
  expect(result?.metadata?.tool_planner).toBe("deterministic/hostname");
});

test("deterministic hostname preserves exact-result wording for the continuation", async () => {
  const planner = new HostToolPlanner({
    model: "qwen3.5:4b",
    fetch: (async () => { throw new Error("must not call local planner"); }) as unknown as typeof fetch,
  });
  await planner.plan({
    input: [{ role: "user", content: "Execute hostname no computador local e responda somente com o resultado real do comando." }],
    tools,
  }, context);
  expect(planner.takeFinalInstruction("task")).toContain("Return only the exact external result");
});

test("machine configuration intent deterministically selects exec before the local LLM", async () => {
  let plannerFetchCalls = 0;
  const planner = new HostToolPlanner({
    model: "qwen3.5:4b",
    fetch: (async () => {
      plannerFetchCalls += 1;
      throw new Error("planner fetch should not run for deterministic machine inspection");
    }) as unknown as typeof fetch,
  });
  const result = await planner.plan({
    input: [{ role: "user", content: "Qual a configuração dessa maquina?" }],
    tools: [{
      type: "function",
      name: "exec",
      description: "Run a shell command",
      parameters: {
        type: "object",
        properties: { command: { type: "string" } },
        required: ["command"],
      },
    }],
  }, {
    taskId: "machine-task",
    turnId: "machine-turn",
    agentId: "Teo",
    privacyClass: "normal",
  });
  const output = (result?.output as { output?: Array<{ name?: string; arguments?: string }> })?.output;
  expect(output?.[0]?.name).toBe("exec");
  expect(output?.[0]?.arguments).toContain("lscpu");
  expect(plannerFetchCalls).toBe(0);
  expect(result?.metadata?.tool_planner).toBe("deterministic/machine-inspection");
});

test("an explicitly named exact exec command bypasses the local LLM and preserves the command", async () => {
  let plannerFetchCalls = 0;
  const planner = new HostToolPlanner({
    model: "qwen3.5:4b",
    fetch: (async () => {
      plannerFetchCalls += 1;
      throw new Error("planner fetch should not run for explicit exact exec");
    }) as unknown as typeof fetch,
  });
  const result = await planner.plan({
    input: [{
      role: "user",
      content: "Use a ferramenta exec para executar exatamente: hostname && uname -r. Depois responda com o resultado.",
    }],
    tools,
  }, context);
  const output = (result?.output as { output?: Array<{ name?: string; arguments?: string }> })?.output;
  expect(output?.[0]?.name).toBe("exec");
  expect(JSON.parse(output?.[0]?.arguments ?? "{}")).toEqual({ command: "hostname && uname -r" });
  expect(result?.metadata?.tool_planner).toBe("deterministic/explicit-exec");
  expect(plannerFetchCalls).toBe(0);
  expect(planner.takeFinalInstruction("task")).toBe("responda com o resultado.");
});

test("explicit exec preserves the requested post-tool response instruction", async () => {
  const planner = new HostToolPlanner({ model: "qwen3.5:4b" });
  await planner.plan({
    input: [{
      role: "user",
      content: "Use a ferramenta local exec para rodar exatamente: printf RW_SYNTH_42. Depois diga em uma frase curta qual texto foi retornado pelo comando.",
    }],
    tools,
  }, context);
  expect(planner.takeFinalInstruction("task")).toBe("diga em uma frase curta qual texto foi retornado pelo comando.");
});

test("explicit exec detection never replays a command after a real tool result", async () => {
  const planner = new HostToolPlanner({
    model: "qwen3.5:4b",
    fetch: (async () => Response.json({
      response: '{"name":"none","arguments":{},"final_instruction":"Return the actual hostname and kernel only."}',
    })) as unknown as typeof fetch,
  });
  const result = await planner.plan({
    input: [
      { role: "user", content: "Use a ferramenta exec para executar exatamente: hostname && uname -r. Depois responda com o resultado." },
      { type: "function_call", call_id: "call_1", name: "exec", arguments: '{"command":"hostname && uname -r"}' },
      { type: "function_call_output", call_id: "call_1", output: "PC-ATENDIMENTO\n6.18.33.2-microsoft-standard-WSL2" },
    ],
    tools,
  }, context);
  expect(result).toBeUndefined();
  expect(planner.takeFinalInstruction("task")).toBe("Return the actual hostname and kernel only.");
});

test("local planner converts selected JSON into a native OpenClaw function call", async () => {
  let sent: Record<string, unknown> = {};
  const planner = new HostToolPlanner({
    model: "qwen3.5:4b",
    fetch: (async (_url: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]) => {
      sent = JSON.parse(String(init?.body));
      return Response.json({ response: '{"name":"exec","arguments":{"command":"uname -r"}}' });
    }) as typeof fetch,
  });
  const result = await planner.plan({
    input: [{ role: "user", content: "Use exec para executar uname -r" }],
    tools,
  }, context);
  expect(sent.think).toBe(false);
  expect(sent.format).toBe("json");
  expect((result?.output as { output: Array<{ name: string }> }).output[0]?.name).toBe("exec");
  expect(result?.metadata?.tool_planner).toBe("ollama/qwen3.5:4b");
});

test("explicit exec stops before a Portuguese response instruction", async () => {
  const planner = new HostToolPlanner({ model: "qwen3.5:4b" });
  const result = await planner.plan({
    input: [{
      role: "user",
      content: "Use obrigatoriamente a ferramenta exec para executar exatamente: cat /proc/sys/kernel/random/uuid. Responda somente com o UUID produzido pelo comando.",
    }],
    tools,
  }, context);
  expect(result?.output).toEqual(expect.objectContaining({
    output: [expect.objectContaining({
      type: "function_call",
      name: "exec",
      arguments: JSON.stringify({ command: "cat /proc/sys/kernel/random/uuid" }),
    })],
  }));
  expect(planner.takeFinalInstruction("task")).toContain("Return only the exact external result");
});

test("an exact compound command wins over hostname wording in the response instruction", async () => {
  const planner = new HostToolPlanner({ model: "qwen3.5:4b" });
  const result = await planner.plan({
    input: [{ role: "user", content: "Use a ferramenta exec para executar exatamente: hostname && uname -r. Depois explique o nome da máquina e o kernel retornados." }],
    tools,
  }, context);
  const output = (result?.output as { output: Array<{ arguments: string }> }).output;
  expect(JSON.parse(output[0]!.arguments)).toEqual({ command: "hostname && uname -r" });
  expect(result?.metadata?.tool_planner).toBe("deterministic/explicit-exec");
});

test("explicit exec stops before an English response instruction", async () => {
  const planner = new HostToolPlanner({ model: "qwen3.5:4b" });
  const result = await planner.plan({
    input: [{
      role: "user",
      content: "Use tool exec and run exactly: hostname. Return only the command output.",
    }],
    tools,
  }, context);
  expect(result?.output).toEqual(expect.objectContaining({
    output: [expect.objectContaining({
      type: "function_call",
      name: "exec",
      arguments: JSON.stringify({ command: "hostname" }),
    })],
  }));
  expect(planner.takeFinalInstruction("task")).toContain("Return only the exact external result");
});

test("local planner returns no tool call when the external result already satisfies the request", async () => {
  const planner = new HostToolPlanner({
    model: "qwen3.5:4b",
    fetch: (async () => Response.json({ response: '{"name":"none","arguments":{},"final_instruction":"Return only the kernel version from the supplied result."}' })) as unknown as typeof fetch,
  });
  const result = await planner.plan({
    input: [
      { role: "user", content: "Execute uname -r" },
      { type: "function_call", call_id: "call_1", name: "exec", arguments: '{"command":"uname -r"}' },
      { type: "function_call_output", call_id: "call_1", output: "Linux-real" },
    ],
    tools,
  }, context);
  expect(result).toBeUndefined();
  expect(planner.takeFinalInstruction("task")).toBe("Return only the kernel version from the supplied result.");
});

test("planner timeout after a real tool result falls back to final synthesis instead of hanging the agent", async () => {
  let signal: AbortSignal | null | undefined;
  const planner = new HostToolPlanner({
    model: "qwen3.5:4b",
    timeoutMs: 25,
    fetch: (async (_url: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]) => {
      signal = init?.signal;
      throw new DOMException("The operation was aborted", "AbortError");
    }) as unknown as typeof fetch,
  });
  const result = await planner.plan({
    input: [
      { role: "user", content: "Execute hostname" },
      { type: "function_call", call_id: "call_1", name: "exec", arguments: '{"command":"hostname"}' },
      { type: "function_call_output", call_id: "call_1", output: "PC-ATENDIMENTO" },
    ],
    tools,
  }, context);
  expect(result).toBeUndefined();
  expect(signal).toBeDefined();
  expect(planner.takeFinalInstruction("task")).toContain("actual external result");
});

test("planner failure before any tool result still fails explicitly", async () => {
  const planner = new HostToolPlanner({
    model: "qwen3.5:4b",
    fetch: (async () => { throw new Error("planner offline"); }) as unknown as typeof fetch,
  });
  await expect(planner.plan({
    input: [{ role: "user", content: "Execute uname -r" }],
    tools,
  }, context)).rejects.toThrow("Local tool planner request failed: planner offline");
});

test("local planner rejects a function outside its candidate set", async () => {
  const planner = new HostToolPlanner({
    model: "qwen3.5:4b",
    fetch: (async () => Response.json({ response: '{"name":"delete_everything","arguments":{}}' })) as unknown as typeof fetch,
  });
  await expect(planner.plan({
    input: [{ role: "user", content: "Execute uname -r" }],
    tools,
  }, context)).rejects.toThrow("unavailable candidate");
});

test.each([
  ["Qual o endereço de ip dessa máquina?", null, "hostname -I"],
  ["Qual o endereço de IP do PC-ATENDIMENTO?", "PC-ATENDIMENTO", "hostname -I"],
  ["Qual o endereço de IP do PC-CASA?", "PC-CASA", "Get-NetIPAddress"],
])("local IP lookup emits a read-only exec for %s without asking another model", async (text, node, command) => {
  const planner = new HostToolPlanner({ model: "test", fetch: async () => { throw Error("unexpected inference"); } });
  const result = await planner.plan({
    input: [{ role: "user", content: text }],
    tools: [{ name: "exec", parameters: { type: "object", properties: {
      command: { type: "string" }, host: { enum: ["node", "gateway"] }, node: { type: "string" },
    }, required: ["command"] } }],
  }, context);
  const call = (result?.output as { output: { name: string; arguments: string }[] }).output[0]!;
  expect(call.name).toBe("exec");
  const args = JSON.parse(call.arguments);
  expect(args.command).toContain(command);
  if (node) expect(args).toMatchObject({ host: "node", node });
  else expect(args).toEqual({ command });
  expect(planner.takeFinalInstruction(context.taskId)).toContain("Return only the exact external result");
});
