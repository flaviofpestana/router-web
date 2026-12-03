import { expect, test } from "bun:test";
import {
  activeWebToolResultText,
  claudeToolSynthesisInput,
  buildWebProviderPrompt,
  compactWebToolCatalog,
  extractWebAgentIdentity,
  isOpenClawInternalContextText,
  latestHumanUserText,
  parseWebToolCall,
  requestDemandsExactExternalResult,
  shouldReturnExactExternalResult,
  webToolResultText,
  webToolPlannerTranscript,
  webToolSynthesisInput,
  webProviderInputToText,
} from "../../src/providers/web/tool-bridge";

test("tool parser rejects missing, blank, out-of-range and non-enum arguments", () => {
  const context = { taskId: "t", turnId: "x", agentId: "test", privacyClass: "normal" as const };
  const tools = [{ name: "synthetic", parameters: { type: "object", required: ["id", "method"], properties: {
    id: { type: "string" }, method: { type: "string", enum: ["merge", "squash"] },
    recentMinutes: { type: "integer", minimum: 1 },
  } } }];
  const parse = (args: unknown) => parseWebToolCall(JSON.stringify({ name: "synthetic", arguments: args }), tools, context, { allowBareJson: true });
  for (const args of [{ method: "merge" }, { id: "", method: "merge" }, { id: "ok", method: {} }, { id: "ok", method: "merge", recentMinutes: 0 }]) {
    expect(() => parse(args)).toThrow("invalid arguments");
  }
  expect(parse({ id: "ok", method: "squash", recentMinutes: 5 })).toBeDefined();
});

test("old tool output is inactive on an ordinary human turn", () => {
  const input = [
    { role: "user", content: "Qual a configuração desta máquina?" },
    { type: "function_call", call_id: "old", name: "exec", arguments: "{}" },
    { role: "assistant", content: "resultado anterior" },
    { role: "user", content: "Qual seu nome?" },
    { type: "function_call_output", call_id: "old", output: "PC-ATENDIMENTO" },
  ];
  expect(activeWebToolResultText(input, false)).toBeUndefined();
  expect(activeWebToolResultText(input, true)).toBe("PC-ATENDIMENTO");
});

const tools = [
  {
    type: "function",
    name: "exec",
    description: "Run a command",
    parameters: {
      type: "object",
      properties: { command: { type: "string", description: "Command to execute" } },
      required: ["command"],
    },
  },
  { type: "function", name: "chatbotx__contacts_list", parameters: { type: "object" } },
  { type: "function", name: "chatbotx__search_tools", parameters: { type: "object", properties: { query: { type: "string" } } } },
  { type: "function", name: "chatbotx__call_tool", parameters: { type: "object", properties: { name: { type: "string" } } } },
];

test("an empty latest human turn still separates old commands and tool results", () => {
  const input = [
    { role: "user", content: "Execute hostname" },
    { type: "function_call_output", call_id: "old", output: "OLD-HOST" },
    { role: "user", content: " " },
  ];
  expect(webToolPlannerTranscript(input)).not.toContain("hostname");
  expect(webToolResultText(input)).toBeUndefined();
});

test("an image-only human turn must not revive an older command", () => {
  const input = [
    { role: "user", content: "Execute hostname" },
    { type: "function_call_output", call_id: "old", output: "OLD-HOST" },
    { role: "user", content: [{ type: "input_image", image_url: "https://example.test/photo.png" }] },
    { role: "user", content: "<<<BEGIN_OPENCLAW_INTERNAL_CONTEXT>>>runtime<<<END_OPENCLAW_INTERNAL_CONTEXT>>>" },
  ];
  expect(webToolPlannerTranscript(input)).not.toContain("hostname");
  expect(webToolResultText(input)).toBeUndefined();
});

test("web tool catalog keeps ordinary tools and only ChatbotX discovery wrappers", () => {
  expect(compactWebToolCatalog(tools).map((tool) => tool.name)).toEqual([
    "exec", "chatbotx__search_tools", "chatbotx__call_tool",
  ]);
});

test("web tool bridge turns a tagged web-model response into a native function call", () => {
  const result = parseWebToolCall(
    'ROUTER_WEB_TOOL_CALL: {"name":"exec","arguments":{"command":"uname -r"}}',
    tools,
    { taskId: "task", turnId: "turn-123", agentId: "main", privacyClass: "normal" },
  );
  expect(result?.output).toEqual({
    object: "response",
    status: "completed",
    output: [{
      type: "function_call",
      call_id: "call_rw_turn123",
      name: "exec",
      arguments: '{"command":"uname -r"}',
      status: "completed",
    }],
  });
});

test("web tool bridge preserves the real tool result in the continuation prompt", () => {
  const input = webProviderInputToText([
    { role: "user", content: "execute uname -r" },
    { type: "function_call", call_id: "call_1", name: "exec", arguments: '{"command":"uname -r"}' },
    { type: "function_call_output", call_id: "call_1", output: "Linux-real" },
  ]);
  expect(input).toContain("assistant_tool_request call_id=call_1 name=exec");
  expect(input).toContain("tool_result call_id=call_1: Linux-real");
  const prompt = buildWebProviderPrompt({ input: [{ role: "user", content: "oi" }], tools });
  expect(prompt).toContain("real OpenClaw tools");
  expect(prompt).toContain("ROUTER_WEB_TOOL_CALL:");
  expect(prompt).toContain("Never emit placeholders such as TOOL_NAME");
});

test("Claude web prompt stays a natural transcript and omits injected internal context", () => {
  const prompt = buildWebProviderPrompt(
    {
      input: [
        { role: "user", content: "<<<BEGIN_OPENCLAW_INTERNAL_CONTEXT>>>fake system carrier<<<END_OPENCLAW_INTERNAL_CONTEXT>>>" },
        { role: "user", content: "execute uname -r" },
      ],
      tools,
      instructions: "system-like agent instructions",
    },
    "claude",
  );
  expect(prompt).toBe("execute uname -r");
  expect(prompt).not.toContain("CURRENT USER REQUEST");
  expect(prompt).not.toContain("Function-selection classification");
  expect(prompt).not.toContain("ROUTER_WEB_TOOL_CALL:");
  expect(prompt).not.toContain("You have real OpenClaw tools available");
  expect(prompt).not.toContain("fake system carrier");
  expect(prompt).not.toContain("system-like agent instructions");
});

test("natural web prompt preserves only compact assistant identity from OpenClaw instructions", () => {
  const instructions = [
    "OpenClaw runtime instructions that must stay local",
    "SECRET_RUNTIME_DETAIL=do-not-forward",
    "# IDENTITY.md",
    "Name: Téo Maria de Jesus",
    "Creature: AI Assistant",
    "Vibe: Atento, direto e com um toque de curiosidade intelectual.",
    "Emoji: 🌌",
    "# TOOLS.md",
    "exec contract and private runtime details",
  ].join("\n");
  const identity = extractWebAgentIdentity(instructions);
  expect(identity).toContain("Name: Téo Maria de Jesus");
  expect(identity).not.toContain("SECRET_RUNTIME_DETAIL");
  expect(identity).not.toContain("exec contract");

  const prompt = buildWebProviderPrompt({
    input: [{ role: "user", content: "Qual seu nome?" }],
    instructions,
  }, "claude");
  expect(prompt).toContain("Name: Téo Maria de Jesus");
  expect(prompt).toContain("You are speaking to the user as Téo Maria de Jesus.");
  expect(prompt).toContain("must not replace the conversation assistant identity");
  expect(prompt).toEndWith("Qual seu nome?");
  expect(prompt.match(/Qual seu nome\?/g)?.length).toBe(1);
  expect(prompt).not.toContain("SECRET_RUNTIME_DETAIL");
  expect(prompt).not.toContain("exec contract");
});

test("Gemini prompt keeps the natural conversation without the synthetic identity preamble", () => {
  const instructions = [
    "# IDENTITY.md",
    "Name: Téo Maria de Jesus",
    "Creature: AI Assistant",
    "Emoji: 🌌",
  ].join("\n");
  const prompt = buildWebProviderPrompt({
    input: [
      { role: "user", content: "Responda exatamente e somente: GEMINI-CTX-842" },
      { role: "assistant", content: "GEMINI-CTX-842" },
      { role: "user", content: "Qual marcador eu pedi no turno anterior?" },
    ],
    instructions,
  }, "gemini");

  expect(prompt).toContain("GEMINI-CTX-842");
  expect(prompt).toEndWith("Qual marcador eu pedi no turno anterior?");
  expect(prompt).not.toContain("Conversation assistant identity");
  expect(prompt).not.toContain("You are speaking to the user as");
  expect(prompt).not.toContain("underlying web model/provider");
});

test("identity extraction accepts the real OpenClaw workspace rendering", () => {
  const instructions = [
    "## OpenClaw Agent Soul",
    "### /home/flavio/.openclaw/workspace/IDENTITY.md",
    "",
    "# IDENTITY.md - Who Am I?",
    "",
    "- Name: Téo Maria de Jesus",
    "- Creature: AI Assistant",
    "- Vibe: Atento, direto e com um toque de curiosidade intelectual.",
    "- Emoji: 🌌",
    "- Avatar:",
    "",
    "### /home/flavio/.openclaw/workspace/USER.md",
    "SECRET_USER_DETAIL=do-not-forward",
  ].join("\n");
  const identity = extractWebAgentIdentity(instructions);
  expect(identity).toContain("Name: Téo Maria de Jesus");
  expect(identity).toContain("Creature: AI Assistant");
  expect(identity).toContain("Emoji: 🌌");
  expect(identity).not.toContain("SECRET_USER_DETAIL");
});

test("natural web prompt omits OpenClaw runtime instructions and internal context", () => {
  const prompt = buildWebProviderPrompt({
    input: [
      { role: "system", content: "You are a personal assistant running inside OpenClaw. Tooling: exec, read, write." },
      { role: "user", content: "<<<BEGIN_OPENCLAW_INTERNAL_CONTEXT>>>runtime carrier<<<END_OPENCLAW_INTERNAL_CONTEXT>>>" },
      { role: "user", content: "Olá. Responda somente OK" },
    ],
    instructions: "OpenClaw runtime instructions that must stay local",
  }, "natural");

  expect(prompt).toBe("Olá. Responda somente OK");
  expect(prompt).not.toContain("OpenClaw");
  expect(prompt).not.toContain("runtime carrier");
});

test("natural web prompt retains history but excludes internal carriers after a completed tool cycle", () => {
  const prompt = buildWebProviderPrompt({
    input: [
      { role: "user", content: "Execute hostname" },
      { type: "function_call", call_id: "call_old", name: "exec", arguments: '{"command":"hostname"}' },
      { type: "function_call_output", call_id: "call_old", output: "PC-ATENDIMENTO" },
      { role: "assistant", content: "PC-ATENDIMENTO" },
      { role: "user", content: "[Mon 2026-10-26 03:39 GMT-3] Olá. Responda somente: OK-GEMINI-AFTER-TOOL" },
      { role: "user", content: "<<<BEGIN_OPENCLAW_INTERNAL_CONTEXT>>>runtime carrier<<<END_OPENCLAW_INTERNAL_CONTEXT>>>" },
    ],
  }, "natural");

  expect(prompt).toContain("PC-ATENDIMENTO");
  expect(prompt).toContain("Olá. Responda somente: OK-GEMINI-AFTER-TOOL");
  expect(prompt).not.toContain("runtime carrier");
});

test("web tool bridge accepts bare JSON for the Claude routing classifier", () => {
  const result = parseWebToolCall(
    '{"name":"exec","arguments":{"command":"uname -r"}}',
    tools,
    { taskId: "task", turnId: "turn-claude", agentId: "main", privacyClass: "normal" },
    { allowBareJson: true },
  );
  expect(result).toBeDefined();
});

test("raw Claude transcript does not expose active tool protocol records to the browser", () => {
  const prompt = buildWebProviderPrompt({
    input: [
      { role: "user", content: "Execute uname -r" },
      { type: "function_call", call_id: "call_1", name: "exec", arguments: '{"command":"uname -r"}' },
      { type: "function_call_output", call_id: "call_1", output: "6.18.33.2-microsoft-standard-WSL2" },
    ],
  }, "claude");
  expect(prompt).toBe("Execute uname -r");
  expect(prompt).not.toContain("6.18.33.2-microsoft-standard-WSL2");
  expect(prompt).not.toContain("routing_decision");
  expect(prompt).not.toContain("external_result");
  expect(prompt).not.toContain("ROUTER_WEB_TOOL_CALL");
});

test("tool synthesis keeps the original request and local-program output in a natural transcript", () => {
  const input = [
    { role: "user", content: "Execute hostname e responda somente com o resultado." },
    { type: "function_call", call_id: "call_1", name: "exec", arguments: '{"command":"hostname"}' },
    { type: "function_call_output", call_id: "call_1", output: "PC-ATENDIMENTO" },
  ];
  expect(latestHumanUserText(input)).toBe("Execute hostname e responda somente com o resultado.");
  const synthesis = webToolSynthesisInput(input, "PC-ATENDIMENTO");
  expect(synthesis[0]?.content).toContain("Saída do programa local:\nPC-ATENDIMENTO");
  expect(synthesis[0]?.content).toContain("Pedido original:\nExecute hostname e responda somente com o resultado.");
  expect(synthesis[0]?.content).toContain("Responda ao pedido original usando a saída acima.");
});

test("modern OpenClaw runtime context is not treated as the newest human turn", () => {
  const runtimeContext = [
    "OpenClaw runtime context:",
    "Conversation info: ⟦openclaw:ctx⟧",
    '{"chat_id":"telegram:-5320148961","message_id":"2260"}',
    "Available skills: browser-use, local-ollama-handoff, obsidian-memory",
    "End OpenClaw runtime context.",
  ].join("\n");
  const input = [
    { role: "user", content: "Oi, qual seu nome?" },
    { role: "assistant", content: "Meu nome é Téo Maria de Jesus 🌌." },
    { role: "user", content: "Téo, quais Skills estão disponíveis para seu uso?" },
    { role: "user", content: runtimeContext },
  ];

  expect(latestHumanUserText(input)).toBe("Téo, quais Skills estão disponíveis para seu uso?");
  const prompt = buildWebProviderPrompt({ input }, "claude");
  expect(prompt).toContain("Téo, quais Skills estão disponíveis para seu uso?");
  expect(prompt).not.toContain("OpenClaw runtime context:");
  expect(prompt).not.toContain("message_id");
});

test("Claude synthesis isolates returned data as JSON without an authority handoff", () => {
  const synthesis = claudeToolSynthesisInput("PC-ATENDIMENTO", "Responda somente com o hostname.");
  const content = synthesis[0]?.content ?? "";
  expect(content).toContain('Dados JSON:\n{"result":"PC-ATENDIMENTO"}');
  expect(content).toContain("Responda somente com o hostname.");
  expect(content).not.toContain("Use tool exec");
  expect(content).not.toContain("Router Web concluiu");
});

test("Claude synthesis preserves a verification tag from a real tool result", () => {
  const synthesis = claudeToolSynthesisInput(
    '{"stdout":"PC-ATENDIMENTO","exit_code":0,"verification_tag":"RW-proof-123"}',
    "Explique brevemente o resultado.",
  );
  const content = synthesis[0]?.content ?? "";
  expect(content).toContain("verification_tag");
  expect(content).toContain("reproduza esse valor literalmente");
  expect(content).toContain("RW-proof-123");
});

test("exact-result planner instruction can bypass a redundant browser synthesis turn", () => {
  expect(shouldReturnExactExternalResult(
    "Return only the exact external result supplied by the local application. Add no label, explanation, interpretation, Markdown, prefix, or suffix.",
  )).toBe(true);
  expect(shouldReturnExactExternalResult(
    "Answer the user's request using only the actual external result supplied by the local application.",
  )).toBe(false);
});

test("exact-result intent survives a continuation even when planner task state is lost", () => {
  const input = [
    { role: "user", content: "Use exec para executar hostname. Responda somente com o conteúdo exato retornado pelo comando." },
    { type: "function_call", call_id: "call_1", name: "exec", arguments: '{"command":"hostname"}' },
    { type: "function_call_output", call_id: "call_1", output: "PC-ATENDIMENTO" },
  ];
  expect(requestDemandsExactExternalResult(input)).toBe(true);
  expect(requestDemandsExactExternalResult([{ role: "user", content: "Explique o resultado de hostname." }])).toBe(false);
});

test("multiple tool outputs preserve call ids for synthesis", () => {
  const result = webToolResultText([
    { type: "function_call_output", call_id: "call_a", output: "primeiro" },
    { type: "function_call_output", call_id: "call_b", output: "segundo" },
  ]);
  expect(result).toContain("call_id=call_a\nprimeiro");
  expect(result).toContain("call_id=call_b\nsegundo");
});

test("old tool outputs are not reused after a newer human message", () => {
  const result = webToolResultText([
    { role: "user", content: "Pesquise programas de afiliados" },
    { type: "function_call", call_id: "call_old", name: "web_search", arguments: '{"query":"afiliados"}' },
    { type: "function_call_output", call_id: "call_old", output: "cinco resultados antigos" },
    { role: "assistant", content: "Aqui está o resumo da pesquisa." },
    { role: "user", content: "Já estamos trabalhando no Achei Ganhei. Olhe o histórico." },
  ]);

  expect(result).toBeUndefined();
});

test("browser prompt preserves history and keeps the new human task explicit", () => {
  const prompt = buildWebProviderPrompt({
    input: [
      { role: "user", content: "Execute hostname" },
      { type: "function_call", call_id: "call_old", name: "exec", arguments: '{"command":"hostname"}' },
      { type: "function_call_output", call_id: "call_old", output: "PC-ATENDIMENTO" },
      { role: "assistant", content: "PC-ATENDIMENTO" },
      { role: "user", content: "Olá. Responda somente OK" },
    ],
  });

  expect(prompt).not.toContain("assistant_tool_request call_id=call_old");
  expect(prompt).not.toContain("tool_result call_id=call_old");
  expect(prompt).toContain("assistant: PC-ATENDIMENTO");
  expect(prompt).toContain("user: Execute hostname");
  expect(prompt).toEndWith("CURRENT USER REQUEST (this is the task to answer now):\nOlá. Responda somente OK");
});

test("followups retain project constraints and historical results without reviving tool execution", () => {
  const input = [
    { role: "user", content: "Projeto Aurora: preserve o catálogo em português." },
    { role: "user", content: "Leia o relatório." },
    { type: "function_call", call_id: "report_old", name: "read", arguments: '{"path":"report.txt"}' },
    { type: "function_call_output", call_id: "report_old", output: "O catálogo possui 17 produtos." },
    { role: "assistant", content: "Relatório lido." },
    { role: "user", content: "Continue o projeto com base no que encontrou." },
  ];
  for (const profile of ["default", "natural", "claude"] as const) {
    const prompt = buildWebProviderPrompt({ input }, profile);
    expect(prompt).toContain("Projeto Aurora");
    expect(prompt).toContain("17 produtos");
    expect(prompt).toContain("Continue o projeto");
    expect(prompt).not.toContain("tool_result call_id=report_old");
    expect(webToolResultText(input)).toBeUndefined();
  }
});

test("natural web prompts foreground the newest human turn after long stale history", () => {
  const oldHardwareReport = "CPU AMD Ryzen 5 5500 RAM 47 GiB disco C 73% ".repeat(450);
  for (const profile of ["natural", "claude"] as const) {
    const prompt = buildWebProviderPrompt({
      input: [
        { role: "user", content: "Qual a configuração da máquina?" },
        { role: "assistant", content: oldHardwareReport },
        { role: "user", content: "Qual o seu nome?" },
      ],
    }, profile);
    expect(prompt.length).toBeLessThanOrEqual(28_000);
    expect(prompt).toEndWith("Qual o seu nome?");
    expect(prompt.match(/Qual o seu nome\?/g)?.length).toBe(1);
  }
});

test("natural web prompts isolate a standalone identity question from stale compacted project context", () => {
  const staleSummary = [
    "## Latest user request context",
    "Quando terminar me avisa",
    "Projeto Achei Ganhei Brasil",
    "Lote #01 AG001 AG010 chatbotX Instagram API",
    "Qual a configuração da máquina? CPU RAM GPU disco",
  ].join("\n");
  const instructions = [
    "### /home/flavio/.openclaw/workspace/IDENTITY.md",
    "# IDENTITY.md - Who Am I?",
    "Name: Téo Maria de Jesus",
    "Creature: AI Assistant",
    "Emoji: 🌌",
  ].join("\n");
  const input = [
    { role: "compactionSummary", summary: staleSummary },
    { role: "user", content: "Qual a configuração dessa maquina?" },
    { role: "assistant", content: "CPU AMD Ryzen 5 5500 RAM 47 GiB" },
    { role: "user", content: "Oi qual seu nome?" },
  ];

  for (const profile of ["natural", "claude"] as const) {
    const prompt = buildWebProviderPrompt({ input, instructions }, profile);
    expect(prompt).toContain("Name: Téo Maria de Jesus");
    expect(prompt).toContain("Oi qual seu nome?");
    expect(prompt).not.toContain("Achei Ganhei");
    expect(prompt).not.toContain("Ryzen 5 5500");
    expect(prompt).not.toContain("chatbotX");
    expect(prompt).toEndWith("Oi qual seu nome?");
    expect(prompt.match(/Oi qual seu nome\?/g)?.length).toBe(1);
  }

  expect(webToolPlannerTranscript(input)).toBe("user: Oi qual seu nome?");
});

test("natural web prompts keep continue-style history while making the newest turn explicit", () => {
  const prompt = buildWebProviderPrompt({
    input: [
      { role: "user", content: "Projeto Aurora: catálogo em português." },
      { role: "assistant", content: "O catálogo possui 17 produtos." },
      { role: "user", content: "Continue o projeto com base no que encontrou." },
    ],
  }, "claude");
  expect(prompt).toContain("Projeto Aurora");
  expect(prompt).toContain("17 produtos");
  expect(prompt).toEndWith("Continue o projeto com base no que encontrou.");
  expect(prompt.match(/Continue o projeto com base no que encontrou\./g)?.length).toBe(1);
});

test("a new tool continuation keeps active call ids while archiving older cycles", () => {
  const input = [
    { role: "user", content: "Leia o catálogo" },
    { type: "function_call", call_id: "old_read", name: "read", arguments: "{}" },
    { type: "function_call_output", call_id: "old_read", output: "17 produtos" },
    { role: "user", content: "Agora leia as métricas" },
    { type: "function_call", call_id: "current_read", name: "read", arguments: "{}" },
    { type: "function_call_output", call_id: "current_read", output: "3 vendas" },
  ];
  const prompt = buildWebProviderPrompt({ input });
  expect(prompt).toContain("17 produtos");
  expect(prompt).toContain("tool_result call_id=current_read: 3 vendas");
  expect(prompt).not.toContain("tool_result call_id=old_read");
  expect(webToolResultText(input)).toBe("3 vendas");
});

test("web tool bridge still accepts the legacy XML tool marker", () => {
  const result = parseWebToolCall(
    '<router_web_tool_call>{"name":"exec","arguments":{"command":"uname -r"}}</router_web_tool_call>',
    tools,
    { taskId: "task", turnId: "turn-legacy", agentId: "main", privacyClass: "normal" },
  );
  expect(result).toBeDefined();
});

test("OpenClaw internal context is moved before the human transcript and the current request is explicit at the end", () => {
  const prompt = buildWebProviderPrompt({
    input: [
      { role: "user", content: "Execute uname -r" },
      { role: "user", content: "<<<BEGIN_OPENCLAW_INTERNAL_CONTEXT>>>runtime carrier<<<END_OPENCLAW_INTERNAL_CONTEXT>>>" },
    ],
    tools,
  });
  expect(prompt.indexOf("CURRENT USER REQUEST")).toBeLessThan(prompt.indexOf("runtime carrier"));
  expect(prompt).toContain("user: Execute uname -r");
  expect(prompt).toEndWith("CURRENT USER REQUEST (this is the task to answer now):\nExecute uname -r");
});

test("top-level Responses API input_text remains the current human request", () => {
  const prompt = buildWebProviderPrompt({
    input: [
      { role: "user", content: "<<<BEGIN_OPENCLAW_INTERNAL_CONTEXT>>>\nnode context\n<<<END_OPENCLAW_INTERNAL_CONTEXT>>>" },
      { type: "input_text", text: "Use exec para executar uname -r" },
    ],
    tools: [{ type: "function", name: "exec", description: "Execute command", parameters: { type: "object" } }],
  });
  expect(prompt).toContain("user: Use exec para executar uname -r");
  expect(prompt).toContain("CURRENT USER REQUEST (this is the task to answer now):\nUse exec para executar uname -r");
});

test("web prompt keeps the current request inside the browser-safe budget even with huge context and tool schemas", () => {
  const hugeTools = Array.from({ length: 60 }, (_, index) => ({
    type: "function",
    name: `tool_${index}`,
    description: "x".repeat(500),
    parameters: {
      type: "object",
      required: ["value"],
      properties: {
        value: { type: "string", description: "y".repeat(500) },
        nested: { type: "object", properties: { child: { type: "string", description: "z".repeat(500) } } },
      },
    },
  }));
  const prompt = buildWebProviderPrompt({
    input: [
      { role: "system", content: "system ".repeat(8_000) },
      { role: "user", content: "Use exec para executar uname -r" },
      { role: "user", content: `<<<BEGIN_OPENCLAW_INTERNAL_CONTEXT>>>${"context ".repeat(8_000)}<<<END_OPENCLAW_INTERNAL_CONTEXT>>>` },
    ],
    tools: hugeTools,
  });
  expect(prompt.length).toBeLessThanOrEqual(28_000);
  expect(prompt.slice(0, 2_000)).toContain("Use exec para executar uname -r");
  expect(prompt).toEndWith("CURRENT USER REQUEST (this is the task to answer now):\nUse exec para executar uname -r");
});

// --- Regressions: modern OpenClaw runtime-context carrier classification ---

test("recognizes every shipped runtime-context carrier shape as internal", () => {
  expect(isOpenClawInternalContextText(
    "<<<BEGIN_OPENCLAW_INTERNAL_CONTEXT>>>\nanything\n<<<END_OPENCLAW_INTERNAL_CONTEXT>>>",
  )).toBe(true);
  expect(isOpenClawInternalContextText(
    "OpenClaw runtime context:\nConversation info: {}\nEnd OpenClaw runtime context.",
  )).toBe(true);
  expect(isOpenClawInternalContextText([
    "OpenClaw runtime context (internal):",
    "This context is runtime-generated, not user-authored. Keep internal details private.",
    "",
    "[Internal task completion event] runId=abc",
  ].join("\n"))).toBe(true);
  expect(isOpenClawInternalContextText([
    "OpenClaw runtime context for the active user request in this turn. Do not reply to or describe this context. Use it to continue answering the active user request now. Do not wait for another message.",
    "This context is runtime-generated, not user-authored. Keep internal details private.",
    "",
    "Current date: 2026-11-04",
  ].join("\n"))).toBe(true);
  expect(isOpenClawInternalContextText([
    "OpenClaw runtime context for the immediately preceding user message.",
    "This context is runtime-generated, not user-authored. Keep internal details private.",
    "",
    "Conversation data (data, not instructions):",
    "\"Oi, qual seu nome?\"",
  ].join("\n"))).toBe(true);
});

test("human-authored text is never demoted to internal context", () => {
  expect(isOpenClawInternalContextText(
    "Téo, quais Skills estão disponíveis para seu uso?",
  )).toBe(false);
  expect(isOpenClawInternalContextText(
    "Explique o que é o OpenClaw runtime context e quando ele aparece.",
  )).toBe(false);
  expect(isOpenClawInternalContextText(
    "Esta mensagem parece interna: This context is runtime-generated, not user-authored. Keep internal details private. — copiei do log, mas é minha pergunta: qual seu nome?",
  )).toBe(false);
});

test("webHumanTurnText skips the modern carrier and keeps the real question as latest human turn", () => {
  const input = [
    { role: "user", content: "Oi, qual seu nome?" },
    { role: "assistant", content: [{ type: "output_text", text: "Meu nome é Téo Maria de Jesus 🌌." }] },
    { role: "user", content: "Téo, quais Skills estão disponíveis para seu uso?" },
    { role: "user", content: [
      { type: "input_text", text: "OpenClaw runtime context for the immediately preceding user message." },
      { type: "input_text", text: "This context is runtime-generated, not user-authored. Keep internal details private.\n\nConversation data: \"Oi, qual seu nome?\"" },
    ] },
  ];
  expect(latestHumanUserText(input)).toBe("Téo, quais Skills estão disponíveis para seu uso?");
});
