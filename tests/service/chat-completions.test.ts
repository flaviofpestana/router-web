import { expect, test } from "bun:test";
import { ProviderRegistry } from "../../src/providers/contracts";
import { createTokenFreeApp } from "../../src/service/app";
import { FakeProvider } from "../helpers/fake-provider";

function post(app: ReturnType<typeof createTokenFreeApp>, payload: Record<string, unknown>) {
  return app.fetch(new Request("http://router-web/v1/chat/completions", {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload),
  }));
}

test("chat completions common payload completes through the internal responses pipeline", async () => {
  const registry = new ProviderRegistry();
  const provider = new FakeProvider("claude-web", "web", "claude-web", { available: true }, undefined, { output: "resposta amigavel" });
  registry.register(provider);
  const app = createTokenFreeApp({ registry });
  const response = await post(app, {
    model: "claude-web",
    messages: [
      { role: "system", content: "Voce e o Téo." },
      { role: "user", content: "Ola, tudo bem?" },
    ],
  });
  expect(response.status).toBe(200);
  const body = await response.json() as Record<string, any>;
  expect(body.object).toBe("chat.completion");
  expect(body.choices[0].message.role).toBe("assistant");
  expect(body.choices[0].message.content).toContain("resposta amigavel");
  expect(body.choices[0].finish_reason).toBe("stop");
  expect(typeof body.usage.total_tokens).toBe("number");
  expect(provider.runs).toBe(1);
  app.close();
});

test("chat completions honors prefixed router-web aliases and local identity shortcut", async () => {
  const registry = new ProviderRegistry();
  let calls = 0;
  const provider = new FakeProvider("chatgpt-web", "web", "chatgpt-web", { available: true }, undefined, { output: "nao deveria rodar" });
  provider.run = async () => { calls += 1; return { output: "nao deveria rodar" }; };
  registry.register(provider);
  const app = createTokenFreeApp({ registry });
  const response = await post(app, {
    model: "router-web/chatgpt-web-medium",
    messages: [{ role: "user", content: "Oi, qual seu nome?" }],
    instructions: "### IDENTITY.md\n- Name: Téo Maria de Jesus\n- Emoji: 🌌",
  });
  expect(response.status).toBe(200);
  const body = await response.json() as Record<string, any>;
  expect(body.choices[0].message.content).toBe("Meu nome é Téo Maria de Jesus 🌌.");
  expect(calls).toBe(0);
  app.close();
});

test("chat completions fail-closed errors keep 400 semantics", async () => {
  const registry = new ProviderRegistry();
  registry.register(new FakeProvider("claude-web", "web", "claude-web", { available: true }));
  const app = createTokenFreeApp({ registry });
  const empty = await post(app, { model: "claude-web", messages: [] });
  expect(empty.status).toBe(400);
  const emptyError = ((await empty.json()) as Record<string, any>).error;
  expect(emptyError.code).toBe("AGENT_INVALID_REQUEST");
  expect(emptyError.type).toBe("invalid_request_error");
  expect(emptyError.param).toBeNull();
  const badModel = await post(app, { model: "router-web/nao-existe", messages: [{ role: "user", content: "oi" }] });
  expect(badModel.status).toBe(400);
  expect(((await badModel.json()) as Record<string, any>).error.type).toBe("invalid_request_error");
  const badRole = await post(app, { model: "claude-web", messages: [{ role: "wizard", content: "oi" }] });
  expect(badRole.status).toBe(400);
  expect(((await badRole.json()) as Record<string, any>).error.type).toBe("invalid_request_error");
  app.close();
});

test("chat completions converts multimodal input and native function calls", async () => {
  const registry = new ProviderRegistry();
  const provider = new FakeProvider("chatgpt-web", "web", "chatgpt-web", { available: true }, undefined, {
    output: {
      status: "completed",
      output: [{ type: "function_call", call_id: "call_weather", name: "weather", arguments: '{"city":"Roma"}' }],
      usage: { input_tokens: 12, output_tokens: 5, total_tokens: 17 },
    },
  });
  registry.register(provider);
  const app = createTokenFreeApp({ registry });
  const response = await post(app, {
    model: "chatgpt-web",
    messages: [{ role: "user", content: [
      { type: "text", text: "O que aparece?" },
      { type: "image_url", image_url: { url: "https://example.test/image.png", detail: "low" } },
    ] }],
    tools: [{ type: "function", function: { name: "weather", parameters: { type: "object" } } }],
    max_completion_tokens: 200,
  });
  expect(response.status).toBe(200);
  const body = await response.json() as Record<string, any>;
  expect(body.choices[0].finish_reason).toBe("tool_calls");
  expect(body.choices[0].message.content).toBeNull();
  expect(body.choices[0].message.tool_calls[0]).toEqual({
    id: "call_weather", type: "function", function: { name: "weather", arguments: '{"city":"Roma"}' },
  });
  expect(body.usage).toEqual({ prompt_tokens: 12, completion_tokens: 5, total_tokens: 17 });
  app.close();
});

test("chat completions streaming emits OpenAI chunks and [DONE]", async () => {
  const registry = new ProviderRegistry();
  const provider = new FakeProvider("gemini-web", "web", "gemini-web", { available: true }, undefined, { output: "stream-final" });
  registry.register(provider);
  const app = createTokenFreeApp({ registry });
  const response = await post(app, { model: "gemini-web", stream: true, messages: [{ role: "user", content: "fale" }] });
  expect(response.status).toBe(200);
  expect(response.headers.get("content-type")).toContain("text/event-stream");
  const text = await response.text();
  expect(text).toContain('"object":"chat.completion.chunk"');
  expect(text).toContain("stream-final");
  expect(text.trimEnd().endsWith("data: [DONE]")).toBe(true);
  app.close();
});

test("responses contract stays intact after chat completions route was added", async () => {
  const registry = new ProviderRegistry();
  const provider = new FakeProvider("claude-web", "web", "claude-web", { available: true }, undefined, { output: "responses-ok" });
  registry.register(provider);
  const app = createTokenFreeApp({ registry });
  const response = await app.fetch(new Request("http://router-web/v1/responses", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ model: "claude-web", input: [{ role: "user", content: "oi" }] }),
  }));
  expect(response.status).toBe(200);
  const body = await response.json() as Record<string, any>;
  expect(body.object).toBe("response");
  app.close();
});
