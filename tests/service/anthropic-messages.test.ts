import { expect, test } from "bun:test";
import { ProviderRegistry } from "../../src/providers/contracts";
import { createTokenFreeApp } from "../../src/service/app";
import { responsesBodyFromAnthropicMessages } from "../../src/service/anthropic-messages";
import { FakeProvider } from "../helpers/fake-provider";

function post(app: ReturnType<typeof createTokenFreeApp>, payload: Record<string, unknown>, requestId?: string) {
  return app.fetch(new Request("http://127.0.0.1/v1/messages", {
    method: "POST",
    headers: { "content-type": "application/json", ...(requestId ? { "x-request-id": requestId } : {}) },
    body: JSON.stringify(payload),
  }));
}

test("Anthropic Messages translates system, user and text responses through Responses", async () => {
  const registry = new ProviderRegistry();
  registry.register(new FakeProvider("claude-web", "web", "claude-web", { available: true }, undefined, { output: "mensagem Anthropic" }));
  const app = createTokenFreeApp({ registry });
  try {
    const response = await post(app, { model: "claude-web", max_tokens: 128, system: "Seja objetivo.", messages: [{ role: "user", content: "Olá" }] }, "anthropic-request");
    expect(response.status).toBe(200);
    expect(response.headers.get("x-request-id")).toBe("anthropic-request");
    const body = await response.json() as Record<string, any>;
    expect(body.type).toBe("message");
    expect(body.role).toBe("assistant");
    expect(body.content).toEqual([{ type: "text", text: "mensagem Anthropic" }]);
    expect(body.stop_reason).toBe("end_turn");
    const logs = await app.fetch(new Request("http://127.0.0.1/health/logs"));
    const logBody = await logs.json() as { events: Array<Record<string, unknown>> };
    expect(logBody.events.at(-1)).toMatchObject({ requestId: "anthropic-request", finalProvider: "claude-web", status: 200 });
    expect(JSON.stringify(logBody)).not.toContain("Seja objetivo");
    expect(JSON.stringify(logBody)).not.toContain("mensagem Anthropic");
  } finally { app.close(); }
});

test("Anthropic Messages streams the standard event sequence", async () => {
  const registry = new ProviderRegistry();
  registry.register(new FakeProvider("gemini-web", "web", "gemini-web", { available: true }, undefined, { output: "stream Anthropic" }));
  const app = createTokenFreeApp({ registry });
  try {
    const response = await post(app, { model: "gemini-web", stream: true, max_tokens: 32, messages: [{ role: "user", content: "oi" }] });
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("text/event-stream");
    const stream = await response.text();
    for (const event of ["message_start", "content_block_start", "content_block_delta", "content_block_stop", "message_delta", "message_stop"]) {
      expect(stream).toContain(`event: ${event}`);
    }
    expect(stream).toContain("stream Anthropic");
  } finally { app.close(); }
});

test("Anthropic tool use and tool result preserve call identifiers", async () => {
  const converted = responsesBodyFromAnthropicMessages({
    model: "claude-web", max_tokens: 64,
    messages: [{ role: "user", content: [{ type: "tool_result", tool_use_id: "tool_1", content: "resultado" }] }],
    tools: [{ name: "weather", input_schema: { type: "object" } }],
    tool_choice: { type: "tool", name: "weather" },
  });
  expect(converted.input).toContainEqual({ type: "message", role: "user", content: [{ type: "function_call_output", call_id: "tool_1", output: "resultado" }] });
  expect(converted.tools).toEqual([{ type: "function", name: "weather", parameters: { type: "object" } }]);
  expect(converted.tool_choice).toEqual({ type: "function", name: "weather" });

  const registry = new ProviderRegistry();
  registry.register(new FakeProvider("chatgpt-web", "web", "chatgpt-web", { available: true }, undefined, {
    output: { status: "completed", output: [{ type: "function_call", call_id: "tool_2", name: "weather", arguments: '{"city":"Roma"}' }] },
  }));
  const app = createTokenFreeApp({ registry });
  try {
    const response = await post(app, { model: "chatgpt-web", max_tokens: 64, messages: [{ role: "user", content: "previsão" }], tools: [{ name: "weather", input_schema: { type: "object" } }] });
    const body = await response.json() as Record<string, any>;
    expect(body.stop_reason).toBe("tool_use");
    expect(body.content[0]).toEqual({ type: "tool_use", id: "tool_2", name: "weather", input: { city: "Roma" } });
  } finally { app.close(); }
});
