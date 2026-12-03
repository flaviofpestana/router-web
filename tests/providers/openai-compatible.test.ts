import { expect, test } from "bun:test";
import { OpenAiCompatibleAdapter } from "../../src/providers/api/openai-compatible";

test("parallel tool history produces one assistant message and preserves result IDs", async () => {
  const calls = ["a", "b"].map((call_id) => ({ type: "function_call", call_id, name: "lookup", arguments: "{}" }));
  const results = ["b", "a"].map((call_id) => ({ type: "function_call_output", call_id, output: call_id }));
  const assistant = { role: "assistant", content: "Vou consultar." };
  let sent: Record<string, unknown>[] = [];
  const adapter = new OpenAiCompatibleAdapter({
    baseUrl: "https://example.invalid/v1",
    model: "test",
    protocol: "chat-completions",
    fetch: (async (_url, init) => {
      sent = JSON.parse(String(init?.body)).messages;
      return Response.json({ choices: [{ message: { content: "ok" } }] });
    }) as typeof fetch,
  });
  for (const batch of [[assistant, ...calls], [...calls, assistant]]) {
    await adapter.run({ input: ["Consulte os dois itens", ...batch, ...results] }, context);
    expect(sent).toEqual([
      { role: "user", content: "Consulte os dois itens" },
      { ...assistant, tool_calls: calls.map(({ call_id: id }) => ({ id, type: "function", function: { name: "lookup", arguments: "{}" } })) },
      { role: "tool", tool_call_id: "b", content: "b" },
      { role: "tool", tool_call_id: "a", content: "a" },
    ]);
  }
  for (const input of [[results[0]], [calls[0]], [calls[0], calls[0]], [...calls, results[0], results[0]]]) {
    await expect(adapter.run({ input }, context)).rejects.toMatchObject({ code: "AGENT_INVALID_REQUEST" });
  }
});

test("duplicate native tool calls are rejected as an invalid provider response", async () => {
  const call = { id: "same", type: "function", function: { name: "lookup", arguments: "{}" } };
  const adapter = new OpenAiCompatibleAdapter({
    baseUrl: "https://example.invalid/v1",
    model: "test",
    protocol: "chat-completions",
    fetch: (async () => Response.json({ choices: [{ message: { tool_calls: [call, call] } }] })) as typeof fetch,
  });
  await expect(adapter.run({ input: "hello" }, context)).rejects.toMatchObject({ code: "PROVIDER_FAILURE" });
});

const context = { taskId: "task", turnId: "turn", agentId: "openclaw", privacyClass: "normal" as const };

test("local text route blocks remote endpoints and redirects and omits optional tools", async () => {
  const options = { model: "gemma", protocol: "chat-completions" as const, localTextContextWindow: 4096 };
  expect(() => new OpenAiCompatibleAdapter({ ...options, baseUrl: "https://example.test/v1" })).toThrow();
  const adapter = new OpenAiCompatibleAdapter({
    ...options,
    baseUrl: "http://127.0.0.1:9931/v1",
    fetch: (async (url, init) => {
      expect(init?.redirect).toBe("error");
      if (String(url).endsWith("/models")) return Response.json({ data: [{ id: "gemma" }] });
      expect(JSON.parse(String(init?.body))).not.toHaveProperty("tools");
      return Response.json({ choices: [{ message: { content: "ok" } }] });
    }) as typeof fetch,
  });
  expect(adapter.family).toBe("local");
  expect(await adapter.health()).toEqual({ available: true });
  expect((await adapter.capabilities()).tools).toBe(false);
  await adapter.run({ input: "hello", tools: [{ type: "function", name: "example" }] }, context);
});

test("chat-completions adapter returns assistant text", async () => {
  let sent: Record<string, unknown> = {};
  const adapter = new OpenAiCompatibleAdapter({
    id: "cloud-test",
    baseUrl: "https://example.invalid/v1",
    model: "flash-model",
    apiKey: "secret",
    protocol: "chat-completions",
    fetch: (async (_url, init) => {
      sent = JSON.parse(String(init?.body));
      return Response.json({ choices: [{ message: { role: "assistant", content: "CLOUD_OK" } }] });
    }) as typeof fetch,
  });
  const result = await adapter.run({ input: [{ role: "user", content: "hello" }] }, context);
  expect(result.output).toEqual({ output_text: "CLOUD_OK" });
  expect(sent.model).toBe("flash-model");
  expect(sent.messages).toEqual([{ role: "user", content: "hello" }]);
});

test("chat-completions adapter converts Responses tools and returns native function calls", async () => {
  let sent: Record<string, unknown> = {};
  const adapter = new OpenAiCompatibleAdapter({
    baseUrl: "https://example.invalid/v1",
    model: "flash-model",
    protocol: "chat-completions",
    fetch: (async (_url, init) => {
      sent = JSON.parse(String(init?.body));
      return Response.json({
        choices: [{
          message: {
            role: "assistant",
            content: null,
            tool_calls: [{ id: "call_cloud", type: "function", function: { name: "exec", arguments: '{"command":"hostname"}' } }],
          },
        }],
      });
    }) as typeof fetch,
  });
  const result = await adapter.run({
    input: [{ role: "user", content: "execute hostname" }],
    tools: [{ type: "function", name: "exec", description: "Run command", parameters: { type: "object" } }],
  }, context);
  expect((sent.tools as Array<Record<string, unknown>>)[0]).toEqual({
    type: "function",
    function: { name: "exec", description: "Run command", parameters: { type: "object" } },
  });
  expect(result.output).toEqual({
    object: "response",
    status: "completed",
    output: [{ type: "function_call", call_id: "call_cloud", name: "exec", arguments: '{"command":"hostname"}', status: "completed" }],
  });
});

test("chat-completions adapter converts function result continuations into tool messages", async () => {
  let sent: Record<string, unknown> = {};
  const adapter = new OpenAiCompatibleAdapter({
    baseUrl: "https://example.invalid/v1",
    model: "flash-model",
    protocol: "chat-completions",
    fetch: (async (_url, init) => {
      sent = JSON.parse(String(init?.body));
      return Response.json({ choices: [{ message: { role: "assistant", content: "PC-ATENDIMENTO" } }] });
    }) as typeof fetch,
  });
  await adapter.run({
    input: [
      { role: "user", content: "hostname" },
      { type: "function_call", call_id: "call_1", name: "exec", arguments: '{"command":"hostname"}' },
      { type: "function_call_output", call_id: "call_1", output: "PC-ATENDIMENTO" },
    ],
  }, context);
  expect(sent.messages).toEqual([
    { role: "user", content: "hostname" },
    { role: "assistant", content: null, tool_calls: [{ id: "call_1", type: "function", function: { name: "exec", arguments: '{"command":"hostname"}' } }] },
    { role: "tool", tool_call_id: "call_1", content: "PC-ATENDIMENTO" },
  ]);
});
