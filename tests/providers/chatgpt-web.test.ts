import { expect, test } from "bun:test";
import {
  CHATGPT_WEB_ROUTER_CONTEXT_WINDOW,
  ChatGptWebAdapter,
  chatbotXDiscoveryInstructions,
  compactOpenClawToolCatalog,
} from "../../src/providers/web/chatgpt-web";

test("ChatGPT Web advertises the measured Medium/High browser context window", async () => {
  const adapter = new ChatGptWebAdapter({
    baseUrl: "http://bridge/openclaw/v1",
    model: "router-web-0.1-medium",
    cwd: "/home/flavio/.openclaw/workspace",
  });

  expect((await adapter.capabilities()).contextWindow).toBe(90_000);
  expect(CHATGPT_WEB_ROUTER_CONTEXT_WINDOW).toBe(90_000);
});

test("ChatGPT Web health checks local bridge reachability without generating a turn", async () => {
  const observed: Array<{ input: string; method?: string }> = [];
  const adapter = new ChatGptWebAdapter({
    baseUrl: "http://bridge/openclaw/v1",
    model: "router-web-0.1-medium",
    cwd: "/home/flavio/.openclaw/workspace",
    fetch: (async (input, init) => {
      observed.push({ input: String(input), method: init?.method });
      return Response.json({
        status: "ok",
        service: "codex-chatgpt-web",
        accepting_turns: true,
      });
    }) as typeof fetch,
  });

  const health = await adapter.health();
  expect(health.available).toBe(true);
  expect(observed).toEqual([{ input: "http://bridge/healthz", method: "GET" }]);
});

test("ChatGPT Web health fails closed for an unrelated or draining listener", async () => {
  const responses = [
    new Response("not found", { status: 404 }),
    Response.json({ status: "ok", service: "other-service", accepting_turns: true }),
    Response.json({ status: "ok", service: "codex-chatgpt-web", accepting_turns: false }),
  ];

  for (const response of responses) {
    const adapter = new ChatGptWebAdapter({
      baseUrl: "http://bridge/openclaw/v1",
      model: "router-web-0.1-medium",
      cwd: "/home/flavio/.openclaw/workspace",
      fetch: (async () => response) as unknown as typeof fetch,
    });
    expect((await adapter.health()).available).toBe(false);
  }
});

test("ChatGPT Web health reports unavailable when the local bridge cannot be reached", async () => {
  const adapter = new ChatGptWebAdapter({
    baseUrl: "http://bridge/openclaw/v1",
    model: "router-web-0.1-medium",
    cwd: "/home/flavio/.openclaw/workspace",
    fetch: (async () => { throw new Error("connection refused"); }) as unknown as typeof fetch,
  });
  expect((await adapter.health()).available).toBe(false);
});

test("ChatGPT Web does not replay a request after an ambiguous socket failure", async () => {
  let attempts = 0;
  const adapter = new ChatGptWebAdapter({
    baseUrl: "http://bridge/openclaw/v1",
    model: "router-web-0.1-medium",
    cwd: "/home/flavio/.openclaw/workspace",
    fetch: (async () => {
      attempts += 1;
      throw new Error("socket connection was closed");
    }) as unknown as typeof fetch,
  });

  await expect(adapter.run(
    { input: [{ role: "user", content: "run hostname" }] },
    { taskId: "task-1", turnId: "turn-1", agentId: "Teo", privacyClass: "normal" },
  )).rejects.toMatchObject({ code: "PROVIDER_POST_DISPATCH_AMBIGUITY" });
  expect(attempts).toBe(1);
});

test("ChatGPT Web adapter sends OpenClaw harness identity headers", async () => {
  let observed: Request | undefined;
  const adapter = new ChatGptWebAdapter({
    baseUrl: "http://bridge/openclaw/v1",
    model: "router-web-0.1-medium",
    cwd: "/home/flavio/.openclaw/workspace",
    fetch: (async (input, init) => {
      observed = new Request(input, init);
      return Response.json({ output: [{ type: "message", content: [{ type: "output_text", text: "ok" }] }] });
    }) as typeof fetch,
  });

  await adapter.run(
    { input: [{ role: "user", content: "oi" }], metadata: { effort: "high" }, toolChoice: "required", instructions: "Act as Lumi" },
    { taskId: "task-1", turnId: "turn-1", agentId: "Teo", privacyClass: "normal" },
  );

  expect(observed?.headers.get("x-token-free-cwd")).toBe("/home/flavio/.openclaw/workspace");
  expect(observed?.headers.get("x-token-free-agent")).toBe("Teo");
  expect(observed?.headers.get("session_id")).toBe("task-1");
  const body = await observed!.json();
  expect(body.model).toBe("router-web-0.1-high");
  expect(body.input).toEqual([{ role: "user", content: "oi" }]);
  expect(body.tool_choice).toBe("required");
  expect(body.instructions).toBe("Act as Lumi");
});

test("ChatGPT Web adapter bounds a huge OpenClaw transcript and keeps the latest Telegram turn", async () => {
  let observed: Request | undefined;
  const adapter = new ChatGptWebAdapter({
    baseUrl: "http://bridge/openclaw/v1",
    model: "router-web-0.1-medium",
    cwd: "/home/flavio/.openclaw/workspace",
    fetch: (async (input, init) => {
      observed = new Request(input, init);
      return Response.json({ output: [{ type: "message", content: [{ type: "output_text", text: "ok" }] }] });
    }) as typeof fetch,
  });
  const history = Array.from({ length: 80 }, (_, index) => ({
    role: index % 2 === 0 ? "user" : "assistant",
    content: `${index}:${"x".repeat(5_000)}`,
  }));
  history.push({
    role: "user",
    content: "[Mon 2026-11-02 09:23 GMT-3] Conversation info: ⟦openclaw:ctx⟧\n\nTéo, quais Skills estão disponíveis para seu uso?",
  });

  await adapter.run(
    { input: history, instructions: "Act as Téo" },
    { taskId: "task-long", turnId: "turn-long", agentId: "Teo", privacyClass: "normal" },
  );
  const body = await observed!.json();
  expect(JSON.stringify(body.input).length).toBeLessThanOrEqual(40_000);
  expect(JSON.stringify(body.input)).toContain("quais Skills estão disponíveis");
});

test("ChatGPT Web reduction removes old completed tool protocol but preserves the active tool result", async () => {
  let observed: Request | undefined;
  const adapter = new ChatGptWebAdapter({
    baseUrl: "http://bridge/openclaw/v1",
    model: "router-web-0.1-medium",
    cwd: "/home/flavio/.openclaw/workspace",
    fetch: (async (input, init) => {
      observed = new Request(input, init);
      return Response.json({ output: [{ type: "message", content: [{ type: "output_text", text: "ok" }] }] });
    }) as typeof fetch,
  });
  await adapter.run({ input: [
    { role: "user", content: "old" },
    { type: "function_call", call_id: "old_call", name: "exec", arguments: "{}" },
    { type: "function_call_output", call_id: "old_call", output: "OLD-HOST" },
    { role: "assistant", content: "old answer" },
    { role: "user", content: "Execute hostname agora" },
    { type: "function_call", call_id: "new_call", name: "exec", arguments: "{}" },
    { type: "function_call_output", call_id: "new_call", output: "PC-ATENDIMENTO" },
  ] }, { taskId: "task-tools", turnId: "turn-tools", agentId: "Teo", privacyClass: "normal" });
  const body = await observed!.json();
  const serialized = JSON.stringify(body.input);
  expect(serialized).toContain("PC-ATENDIMENTO");
  expect(serialized).toContain("new_call");
  expect(serialized).not.toContain("old_call\",\"name\":\"exec");
});

test("ChatGPT Web adapter rejects a failed bridge response instead of returning it as assistant output", async () => {
  const adapter = new ChatGptWebAdapter({
    baseUrl: "http://bridge/openclaw/v1",
    model: "router-web-0.1-medium",
    cwd: "/home/flavio/.openclaw/workspace",
    fetch: (async () => Response.json({
      status: "failed",
      output: [],
      error: { code: "upstream_server_error", message: "round replay failed" },
    })) as unknown as typeof fetch,
  });

  await expect(adapter.run(
    { input: [{ role: "user", content: "oi" }], metadata: { effort: "medium" } },
    { taskId: "task-1", turnId: "turn-1", agentId: "Lumi", privacyClass: "normal" },
  )).rejects.toThrow("round replay failed");
});

test("ChatGPT Web adapter keeps ChatbotX discovery tools and removes expanded ChatbotX schemas", async () => {
  const tools = [
    { type: "function", name: "exec", parameters: { type: "object" } },
    { type: "function", name: "chatbotx__search_tools", parameters: { type: "object" } },
    { type: "function", name: "chatbotx__call_tool", parameters: { type: "object" } },
    { type: "function", name: "chatbotx__flows_create", parameters: { type: "object", properties: { giant: { type: "string" } } } },
    { type: "function", name: "chatbotx__contacts_search", parameters: { type: "object" } },
  ];

  expect(compactOpenClawToolCatalog(tools)?.map((tool) => (tool as { name: string }).name)).toEqual([
    "exec",
    "chatbotx__search_tools",
    "chatbotx__call_tool",
  ]);
  expect(chatbotXDiscoveryInstructions("Act as Téo", tools)).toContain("chatbotx__search_tools");
  expect(chatbotXDiscoveryInstructions("Act as Téo", tools)).toContain("chatbotx__call_tool");
});
