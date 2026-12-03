import { expect, test } from "bun:test";
import { OllamaAdapter } from "../../src/providers/local/ollama";

const context = { taskId: "test", turnId: "turn", agentId: "teo", privacyClass: "normal" as const };

test("Ollama rejects empty and error payloads instead of reporting a successful blank answer", async () => {
  for (const payload of [{ response: "" }, { response: "  " }, {}, { error: "unavailable", response: "text" }]) {
    const adapter = new OllamaAdapter({ model: "qwen3.5:4b", fetch: (async () => Response.json(payload)) as unknown as typeof fetch });
    await expect(adapter.run({ input: "oi" }, context)).rejects.toThrow("usable response text");
  }
});

test("Ollama fallback disables thinking and preserves actual response text", async () => {
  let sent: Record<string, unknown> = {};
  const adapter = new OllamaAdapter({ model: "qwen3.5:4b", fetch: (async (_url, init) => {
    sent = JSON.parse(String(init?.body));
    return Response.json({ response: "OK" });
  }) as typeof fetch });
  expect((await adapter.run({ input: "oi" }, context)).output).toBe("OK");
  expect(sent.think).toBe(false);
  expect(sent.model).toBe("qwen3.5:4b");
});
