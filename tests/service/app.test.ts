import { expect, test } from "bun:test";
import { ProviderRegistry } from "../../src/providers/contracts";
import { createTokenFreeApp, requestNeedsTools } from "../../src/service/app";
import { FakeProvider } from "../helpers/fake-provider";
import type { ProviderExecutionContext, ProviderRequest } from "../../src/core/types";
import { ProviderFailure, TokenFreeError } from "../../src/core/errors";
import { WebSafetyGovernor } from "../../src/providers/web/governor";
import { TokenFreeDb } from "../../src/storage/db";
import { StateRepository } from "../../src/storage/state";

test("optional bearer authentication protects model enumeration, diagnostics and inference", async () => {
  const app = createTokenFreeApp({ apiToken: "test-secret" });
  const modelsUrl = "http://router-web/v1/models";
  const unauthenticated = await app.fetch(new Request(modelsUrl));
  expect(unauthenticated.status).toBe(401);
  expect(unauthenticated.headers.get("www-authenticate")).toBe("Bearer");
  expect((await app.fetch(new Request("http://router-web/health/providers"))).status).toBe(401);
  const request = new Request("http://router-web/v1/responses", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ input: [{ role: "user", content: "Hello" }] }),
  });
  expect((await app.fetch(request)).status).toBe(401);
  expect((await app.fetch(new Request(modelsUrl, { headers: { authorization: "Bearer wrong" } }))).status).toBe(401);
  expect((await app.fetch(new Request(modelsUrl, { headers: { authorization: "Bearer test-secret" } }))).status).toBe(200);
  expect((await app.fetch(new Request("http://router-web/health"))).status).toBe(200);
  app.close();
});

test("JSON input is bounded and malformed requests receive HTTP 400", async () => {
  const app = createTokenFreeApp({ maxRequestBytes: 65 });
  const send = (body: string, extraHeaders: Record<string, string> = {}) => app.fetch(new Request("http://router-web/v1/responses", {
    method: "POST", headers: { "content-type": "application/json", ...extraHeaders }, body,
  }));
  expect((await send("x" )).status).toBe(400);
  expect((await send("[]")).status).toBe(400);
  expect((await send(JSON.stringify({ input: "a".repeat(100) }))).status).toBe(413);
  expect((await send("{}", { "content-length": "1000" })).status).toBe(413);
  app.close();
});

test("unknown model ids never silently become Auto", async () => {
  const registry = new ProviderRegistry();
  const provider = new FakeProvider("local", "local");
  registry.register(provider);
  const app = createTokenFreeApp({ registry });
  try {
    const response = await app.fetch(new Request("http://router-web/v1/responses", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ model: "gemni-web", input: "Oi" }),
    }));
    expect(response.status).toBe(400);
    expect((await response.json()).error.code).toBe("AGENT_UNKNOWN_MODEL");
    expect(provider.runs).toBe(0);
  } finally {
    app.close();
  }
});

test("Responses exposes a request id and logs only sanitized routing evidence", async () => {
  const registry = new ProviderRegistry();
  const failed = new FakeProvider("gemini-web", "web", "gemini-web");
  failed.run = async () => { throw new Error("provider returned SECRET-RESPONSE"); };
  registry.register(failed);
  registry.register(new FakeProvider("local", "local", "local-model"));
  const logs: string[] = [];
  const app = createTokenFreeApp({ registry, logger: (line) => logs.push(line) });
  try {
    const response = await app.fetch(new Request("http://router-web/openclaw/v1/responses", {
      method: "POST",
      headers: { "content-type": "application/json", "x-request-id": "telegram-42", authorization: "Bearer SECRET-TOKEN" },
      body: JSON.stringify({ model: "auto", input: "SECRET-PROMPT" }),
    }));
    expect(response.status).toBe(200);
    expect(response.headers.get("x-request-id")).toBe("telegram-42");
    const body = await response.json() as { router_web: { request_id: string; provider_id: string; fallback_chain: string[] } };
    expect(body.router_web).toMatchObject({ request_id: "telegram-42", provider_id: "local", fallback_chain: ["gemini-web"] });
    expect(logs).toHaveLength(1);
    expect(logs[0]).toContain('"requestId":"telegram-42"');
    expect(logs[0]).toContain('"finalProvider":"local"');
    expect(logs[0]).not.toContain("SECRET");
  } finally {
    app.close();
  }
});

test("top-level input_text controls current tool intent instead of an older message", () => {
  const tools = [{ type: "function", name: "exec" }];
  expect(requestNeedsTools({ tools }, [{ type: "input_text", text: "Execute hostname" }], {})).toBe(true);
  expect(requestNeedsTools({ tools }, [
    { role: "user", content: "Execute hostname" },
    { type: "input_text", text: "Oi" },
  ], {})).toBe(false);
});

test("text-only Claude discards a link preview without penalizing later text turns", async () => {
  const registry = new ProviderRegistry();
  const provider = new FakeProvider("claude-web", "web", "claude-web", { available: true },
    { text: true, vision: false, tools: true, streaming: false, contextWindow: 128000, sensitiveAllowed: true });
  const inputs: unknown[] = [];
  provider.run = async request => {
    inputs.push(request.input);
    if (JSON.stringify(request.input).includes("image_url")) throw new Error("unsupported media");
    return { output: { output_text: "ok" } };
  };
  registry.register(provider);
  const app = createTokenFreeApp({ registry });
  const send = (content: unknown[]) => app.fetch(new Request("http://router-web/openclaw/v1/responses", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ model: "claude-web", input: [{ role: "user", content }] }),
  }));
  const preview = { type: "input_image", image_url: "data:image/png;base64,AAAA" };
  const caption = { type: "input_text", text: "Review https://example.test/project" };
  try {
    const mixed = await send([caption, preview]);
    expect(mixed.status).toBe(200);
    expect((await mixed.json()).router_web.ignored_image_blocks).toBe(1);
    expect(inputs[0]).toEqual([{ role: "user", content: [caption] }]);
    for (let i = 0; i < 3; i++) expect((await send([preview])).status).toBe(400);
    expect((await send([{ type: "input_text", text: "Oi" }])).status).toBe(200);
    expect(inputs).toHaveLength(2);
  } finally { app.close(); }
});

test("a known continuation forwards original user, tool call and actual result in the same session", async () => {
  const registry = new ProviderRegistry();
  const provider = new FakeProvider("local", "local");
  const observed: { request: ProviderRequest; context: ProviderExecutionContext }[] = [];
  provider.run = async (request, context) => {
    observed.push({ request, context });
    return { output: { output: observed.length === 1
      ? [{ type: "function_call", call_id: "call_write", name: "write", arguments: "{}" }]
      : [{ type: "message", role: "assistant", content: [{ type: "output_text", text: "confirmed" }] }] } };
  };
  registry.register(provider);
  const app = createTokenFreeApp({ registry });
  const send = (body: Record<string, unknown>) => app.fetch(new Request("http://token-free/v1/responses", {
    method: "POST", headers: { "content-type": "application/json", session_id: "lumi-session" },
    body: JSON.stringify(body),
  }));
  const first = await (await send({ input: [{ role: "user", content: "write proof" }] })).json();
  const next = await send({ previous_response_id: first.id,
    input: [{ type: "function_call_output", call_id: "call_write", output: "wrote file" }] });
  expect(next.status).toBe(200);
  expect(observed[1]?.request.input).toEqual([
    { role: "user", content: "write proof" },
    { type: "function_call", call_id: "call_write", name: "write", arguments: "{}" },
    { type: "function_call_output", call_id: "call_write", output: "wrote file" },
  ]);
  expect(observed[1]?.context.taskId).toBe("lumi-session");
  app.close();
});

test("a second tool cycle with a full transcript and response ID does not replay cached history", async () => {
  const registry = new ProviderRegistry();
  const provider = new FakeProvider("local", "local");
  const seen: ProviderRequest[] = [];
  const call = (id: string) => ({ type: "function_call", call_id: id, name: "exec", arguments: "{}" });
  provider.run = async (request) => {
    seen.push(request);
    return { output: seen.length % 2 === 1
      ? { output: [call(seen.length === 1 ? "first" : "second")] }
      : { output_text: "Confirmed" } };
  };
  registry.register(provider);
  const app = createTokenFreeApp({ registry });
  const send = (input: unknown[], previous_response_id?: string) => app.fetch(new Request("http://router-web/openclaw/v1/responses", {
    method: "POST", headers: { "content-type": "application/json", session_id: "two-tool-turns" },
    body: JSON.stringify({ input, previous_response_id }),
  }));
  try {
    const first = { role: "user", content: "Run command one" };
    const result = { type: "function_call_output", call_id: "first", output: "A".repeat(20_000) };
    const initial = await send([first]);
    expect(initial.status).toBe(200);
    const synthesized = await send([result], (await initial.json()).id);
    expect(synthesized.status).toBe(200);
    const history = [first, call("first"), result, { role: "assistant", content: "Confirmed" }, { role: "user", content: "Run command two" }];
    const second = await send(history, (await synthesized.json()).id);
    expect(second.status).toBe(200);
    expect(seen[2]?.metadata?.continuation).toBe(false);
    const replay = [...history, call("second"), { type: "function_call_output", call_id: "second", output: "B" }];
    const final = await send(replay, (await second.json()).id);
    expect(final.status).toBe(200);
    expect(seen[3]?.input).toEqual(replay);
  } finally {
    app.close();
  }
});

test("a stateless full-transcript tool continuation is recognized without previous_response_id", async () => {
  const registry = new ProviderRegistry();
  const provider = new FakeProvider("gemini-web", "web", "gemini-web");
  let observed: ProviderRequest | undefined;
  provider.run = async (request) => {
    observed = request;
    return { output: { output_text: "RW-GEMINI-TOOL-OK" } };
  };
  registry.register(provider);
  const app = createTokenFreeApp({ registry });
  const input = [
    { type: "message", role: "user", content: [{ type: "input_text", text: "Use exec e responda somente com o resultado." }] },
    { type: "function_call", call_id: "call_1", name: "exec", arguments: '{"command":"hostname"}' },
    { type: "function_call_output", call_id: "call_1", output: "PC-ATENDIMENTO" },
  ];
  const response = await app.fetch(new Request("http://router-web/v1/responses", {
    method: "POST",
    headers: { "content-type": "application/json", session_id: "teo-stateless" },
    body: JSON.stringify({
      model: "gemini-web",
      input,
      tools: [{ type: "function", name: "exec" }],
      tool_choice: "auto",
    }),
  }));
  expect(response.status).toBe(200);
  expect(observed?.input).toEqual(input);
  expect(observed?.metadata?.continuation).toBe(true);
  expect(observed?.metadata?.requires_tools).toBe(true);
  app.close();
});

test("tool output stays executable in JSON and streaming Responses", async () => {
  const registry = new ProviderRegistry();
  const call = { id: "fc_1", type: "function_call", call_id: "call_1", name: "write",
    arguments: JSON.stringify({ path: "proof.txt", content: "ok" }), status: "completed" };
  registry.register(new FakeProvider("web", "web", "web-model", { available: true }, undefined,
    { output: { object: "response", status: "completed", output: [call] } }));
  const app = createTokenFreeApp({ registry });
  for (const stream of [false, true]) {
    const response = await app.fetch(new Request("http://token-free/v1/responses", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ input: [{ role: "user", content: "write proof" }], stream }),
    }));
    if (stream) {
      const sse = await response.text();
      expect(sse).toContain('"type":"response.function_call_arguments.delta"');
      expect(sse).toContain('"call_id":"call_1"');
      expect(sse).not.toContain("response.output_text.delta");
    } else expect((await response.json()).output).toEqual([call]);
  }
  app.close();
});

test("accepts an OpenClaw-sized Responses payload with instructions, 51 tools, history and streaming", async () => {
  const registry = new ProviderRegistry();
  const provider = new FakeProvider("gemini-web", "web", "gemini-web");
  let observed: ProviderRequest | undefined;
  provider.run = async (request) => {
    observed = request;
    return { output: { output_text: "payload-ok" } };
  };
  registry.register(provider);
  const tools = Array.from({ length: 51 }, (_, index) => ({
    type: "function",
    name: `tool_${index}`,
    description: `Synthetic OpenClaw tool ${index}`,
    parameters: {
      type: "object",
      properties: { value: { type: "string" } },
      additionalProperties: false,
    },
  }));
  const app = createTokenFreeApp({ registry });
  const response = await app.fetch(new Request("http://router-web/v1/responses", {
    method: "POST",
    headers: { "content-type": "application/json", session_id: "telegram-real-shape" },
    body: JSON.stringify({
      model: "gemini-web",
      instructions: "You are the Téo runtime. Preserve the conversation context.",
      max_output_tokens: 4096,
      stream: true,
      tool_choice: "auto",
      tools,
      input: [
        { role: "user", content: [{ type: "input_text", text: "mensagem anterior" }] },
        { role: "assistant", content: [{ type: "output_text", text: "resposta anterior" }] },
        { role: "user", content: [{ type: "input_text", text: "oi" }] },
      ],
    }),
  }));
  expect(response.status).toBe(200);
  expect(response.headers.get("content-type")).toContain("text/event-stream");
  expect(await response.text()).toContain("payload-ok");
  expect(observed?.instructions).toContain("Téo runtime");
  expect(observed?.tools?.length).toBe(51);
  expect(observed?.input).toHaveLength(3);
  app.close();
});

test("lists only registered Web routes and Auto without probing provider login", async () => {
  const registry = new ProviderRegistry();
  registry.register(new FakeProvider("gemini-web", "web"));
  registry.register(new FakeProvider("local", "local"));
  const app = createTokenFreeApp({ registry });
  const response = await app.fetch(new Request("http://token-free/v1/models"));
  const body = await response.json() as { data: Array<{ id: string }> };
  expect(body.data.map((item) => item.id)).toEqual([
    "auto", "auto-low", "auto-medium", "auto-high",
    "gemini-web",
  ]);
  expect(body.data.some((item) => item.id.startsWith("router-web-0.1"))).toBe(false);
  app.close();
  const empty = createTokenFreeApp();
  try {
    const models = await (await empty.fetch(new Request("http://router-web/v1/models"))).json();
    expect(models.data).toEqual([]);
  } finally {
    empty.close();
  }
});

test("health endpoints expose registered providers and their live capability state", async () => {
  const registry = new ProviderRegistry();
  registry.register(new FakeProvider(
    "gemini-web",
    "web",
    "gemini-web",
    { available: true, recentLatencyMs: 42 },
    { text: true, vision: false, tools: true, streaming: false, contextWindow: 128000 },
  ));
  registry.register(new FakeProvider(
    "claude-web",
    "web",
    "claude-web",
    { available: false },
    { text: true, vision: false, tools: true, streaming: false, contextWindow: 200000 },
  ));
  const app = createTokenFreeApp({ registry });

  const health = await (await app.fetch(new Request("http://router-web/health"))).json() as {
    registered_providers: string[];
  };
  expect(health.registered_providers).toEqual(["gemini-web", "claude-web"]);

  const shallow = await (await app.fetch(new Request("http://router-web/health/providers"))).json() as {
    probe: string;
    providers: Array<{ id: string; available: boolean | null; probe: string }>;
  };
  expect(shallow.probe).toBe("shallow");
  expect(shallow.providers).toHaveLength(17);
  expect(shallow.providers.find((provider) => provider.id === "gemini-web")).toMatchObject({ id: "gemini-web", available: null, probe: "not_run" });
  expect(shallow.providers.find((provider) => provider.id === "claude-web")).toMatchObject({ id: "claude-web", available: null, probe: "not_run" });

  const detailed = await (await app.fetch(new Request("http://router-web/health/providers?probe=deep"))).json() as {
    providers: Array<{ id: string; available: boolean; models: string[] }>;
  };
  expect(detailed.providers).toHaveLength(17);
  expect(detailed.providers.find((provider) => provider.id === "gemini-web")).toMatchObject({
    id: "gemini-web",
    available: true,
    models: ["gemini-web"],
  });
  expect(detailed.providers.find((provider) => provider.id === "claude-web")).toMatchObject({ id: "claude-web", available: false });
  app.close();
});

test("shallow provider diagnostics do not wait for or contend with a slow live health probe", async () => {
  const registry = new ProviderRegistry();
  const provider = new FakeProvider("claude-web", "web", "claude-web");
  provider.health = async () => {
    await new Promise((resolve) => setTimeout(resolve, 5_000));
    return { available: true };
  };
  registry.register(provider);
  const app = createTokenFreeApp({ registry });

  const started = Date.now();
  const response = await app.fetch(new Request("http://router-web/health/providers"));
  const elapsed = Date.now() - started;
  const body = await response.json() as { providers: Array<{ probe: string; available: boolean | null }> };

  expect(response.status).toBe(200);
  expect(elapsed).toBeLessThan(500);
  expect(body.providers.find((provider) => provider.probe === "not_run")).toMatchObject({ probe: "not_run", available: null });
  app.close();
});

test("unknown continuation fails explicitly instead of losing its user context", async () => {
  const registry = new ProviderRegistry();
  registry.register(new FakeProvider("web", "web", "web-model", { available: true }, undefined, { output: "continued" }));
  const app = createTokenFreeApp({ registry });
  const response = await app.fetch(new Request("http://router-web/v1/responses", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      model: "router-web-0.1-medium",
      previous_response_id: "resp_previous",
      input: [{ type: "function_call_output", call_id: "call_1", output: "ok" }],
    }),
  }));
  expect(response.status).toBe(400);
  expect(await response.text()).toContain("Previous response is unavailable");
  app.close();
});

test("stale previous response id recovers from a normal OpenClaw full-history turn", async () => {
  const registry = new ProviderRegistry();
  const provider = new FakeProvider("web", "web", "web-model", { available: true }, undefined, { output: "recovered" });
  const observed: ProviderRequest[] = [];
  provider.run = async (request) => {
    observed.push(request);
    return { output: "recovered" };
  };
  registry.register(provider);
  const app = createTokenFreeApp({ registry });
  const input = [
    { role: "user", content: "mensagem anterior" },
    { role: "assistant", content: "resposta anterior" },
    { role: "user", content: "Oi" },
  ];
  const response = await app.fetch(new Request("http://router-web/v1/responses", {
    method: "POST",
    headers: { "content-type": "application/json", session_id: "teo-session" },
    body: JSON.stringify({
      previous_response_id: "rw_lost_after_restart",
      input,
    }),
  }));
  expect(response.status).toBe(200);
  expect(observed[0]?.input).toEqual(input);
  app.close();
});

test("known previous response id does not duplicate a normal OpenClaw full-history turn", async () => {
  const registry = new ProviderRegistry();
  const provider = new FakeProvider("web", "web", "web-model", { available: true }, undefined, { output: "ok" });
  const observed: ProviderRequest[] = [];
  provider.run = async (request) => {
    observed.push(request);
    return { output: "ok" };
  };
  registry.register(provider);
  const app = createTokenFreeApp({ registry });
  const send = (body: Record<string, unknown>) => app.fetch(new Request("http://router-web/v1/responses", {
    method: "POST",
    headers: { "content-type": "application/json", session_id: "telegram-known-session" },
    body: JSON.stringify(body),
  }));

  const firstResponse = await send({
    input: [{ role: "user", content: "mensagem anterior" }],
  });
  expect(firstResponse.status).toBe(200);
  const firstBody = await firstResponse.json() as { id: string };
  const fullHistory = [
    { role: "user", content: "mensagem anterior" },
    { role: "assistant", content: "ok" },
    { role: "user", content: "Oi" },
  ];

  const secondResponse = await send({
    previous_response_id: firstBody.id,
    input: fullHistory,
  });
  expect(secondResponse.status).toBe(200);
  expect(observed[1]?.input).toEqual(fullHistory);
  app.close();
});

test("optional OpenClaw tool catalog does not exclude a text-only fallback", async () => {
  const registry = new ProviderRegistry();
  registry.register(new FakeProvider(
    "local",
    "local",
    "local-model",
    { available: true },
    { text: true, vision: false, tools: false, streaming: false, contextWindow: 4096, sensitiveAllowed: true },
    { output: "plain-text-ok" },
  ));
  const app = createTokenFreeApp({ registry });
  const response = await app.fetch(new Request("http://token-free/v1/responses", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      model: "router-web-0.1-medium",
      input: [{ role: "user", content: "oi" }],
      tools: [{ type: "function", name: "read" }],
      tool_choice: "auto",
    }),
  }));
  expect(response.status).toBe(200);
  const body = await response.json() as { router_web: { provider_id: string } };
  expect(body.router_web.provider_id).toBe("local");
  app.close();
});

test("context overflow is returned as HTTP 413 with the original provider message", async () => {
  const registry = new ProviderRegistry();
  const provider = new FakeProvider("chatgpt-web", "web", "router-web-0.1-medium");
  provider.run = async () => {
    throw new ProviderFailure(
      "ChatGPT Web bridge failed: input exceeds the 90,000-token context window",
      false,
      true,
    );
  };
  registry.register(provider);
  const app = createTokenFreeApp({ registry });
  const response = await app.fetch(new Request("http://router-web/v1/responses", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ model: "auto", input: [{ role: "user", content: "oi" }] }),
  }));
  expect(response.status).toBe(413);
  const body = await response.json() as { error: { code: string; message: string } };
  expect(body.error.code).toBe("PROVIDER_CONTEXT_OVERFLOW");
  expect(body.error.message).toContain("context window");
  app.close();
});

test("a pinned web model is never silently rerouted to another provider", async () => {
  const registry = new ProviderRegistry();
  registry.register(new FakeProvider(
    "gemini-web",
    "web",
    "gemini-web",
    { available: true },
    { text: true, vision: false, tools: false, streaming: false, contextWindow: 200000, sensitiveAllowed: true },
    { output: "gemini-text" },
  ));
  registry.register(new FakeProvider(
    "chatgpt-web",
    "web",
    "router-web-0.1-medium",
    { available: true },
    { text: true, vision: true, tools: true, streaming: false, contextWindow: 128000, sensitiveAllowed: true },
    { output: "tool-route-ok" },
  ));
  const app = createTokenFreeApp({ registry });
  const response = await app.fetch(new Request("http://token-free/v1/responses", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      model: "gemini-web",
      input: [{ role: "user", content: "Execute uname -r no terminal" }],
      tools: [{ type: "function", name: "exec" }],
      tool_choice: "auto",
    }),
  }));
  expect(response.status).toBe(400);
  const body = await response.json() as { error: { code: string; details?: { providerId?: string; requiresTools?: boolean } } };
  expect(body.error.code).toBe("ROUTER_SELECTED_ROUTE_INCOMPATIBLE");
  expect(body.error.details).toMatchObject({ providerId: "gemini-web", requiresTools: true });
  app.close();
});

test("a pinned text-only web model detects explicit tool intent even when OpenClaw omits the tool catalog", async () => {
  const registry = new ProviderRegistry();
  registry.register(new FakeProvider(
    "gemini-web",
    "web",
    "gemini-web",
    { available: true },
    { text: true, vision: false, tools: false, streaming: false, contextWindow: 200000, sensitiveAllowed: true },
    { output: "generic-gemini-error" },
  ));
  registry.register(new FakeProvider(
    "chatgpt-web",
    "web",
    "router-web-0.1-medium",
    { available: true },
    { text: true, vision: true, tools: true, streaming: false, contextWindow: 128000, sensitiveAllowed: true },
    { output: "tool-route-ok" },
  ));
  const app = createTokenFreeApp({ registry });
  const response = await app.fetch(new Request("http://token-free/v1/responses", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      model: "gemini-web",
      input: [{ role: "user", content: "Execute uname -r no terminal" }],
    }),
  }));
  expect(response.status).toBe(400);
  const body = await response.json() as { error: { code: string; details?: { providerId?: string; requiresTools?: boolean } } };
  expect(body.error.code).toBe("ROUTER_SELECTED_ROUTE_INCOMPATIBLE");
  expect(body.error.details).toMatchObject({ providerId: "gemini-web", requiresTools: true });
  app.close();
});

test("a later text-only turn does not inherit an earlier tool requirement", async () => {
  const registry = new ProviderRegistry();
  registry.register(new FakeProvider(
    "gemini-web",
    "web",
    "gemini-web",
    { available: true },
    { text: true, vision: false, tools: false, streaming: false, contextWindow: 200000, sensitiveAllowed: true },
    { output: "gemini-text" },
  ));
  registry.register(new FakeProvider(
    "chatgpt-web",
    "web",
    "router-web-0.1-medium",
    { available: true },
    { text: true, vision: true, tools: true, streaming: false, contextWindow: 128000, sensitiveAllowed: true },
    { output: "tool-route-ok" },
  ));
  const app = createTokenFreeApp({ registry });
  const send = (body: Record<string, unknown>) => app.fetch(new Request("http://token-free/v1/responses", {
    method: "POST",
    headers: { "content-type": "application/json", session_id: "same-session" },
    body: JSON.stringify(body),
  }));

  const toolTurn = await send({
    model: "auto",
    input: [{ role: "user", content: "Execute uname -r no terminal" }],
    tools: [{ type: "function", name: "exec" }],
    tool_choice: "auto",
  });
  expect(toolTurn.status).toBe(200);

  const textTurn = await send({
    model: "gemini-web",
    input: [{ role: "user", content: "oi" }],
    tools: [{ type: "function", name: "exec" }],
    tool_choice: "auto",
  });
  expect(textTurn.status).toBe(200);
  const body = await textTurn.json() as { router_web: { provider_id: string } };
  expect(body.router_web.provider_id).toBe("gemini-web");
  app.close();
});

test("full OpenClaw history does not make a new greeting inherit an old tool request", async () => {
  const registry = new ProviderRegistry();
  registry.register(new FakeProvider(
    "gemini-web",
    "web",
    "gemini-web",
    { available: true },
    { text: true, vision: false, tools: false, streaming: false, contextWindow: 200000, sensitiveAllowed: true },
    { output: "gemini-history-ok" },
  ));
  const app = createTokenFreeApp({ registry });
  const response = await app.fetch(new Request("http://token-free/v1/responses", {
    method: "POST",
    headers: { "content-type": "application/json", session_id: "telegram-shaped-session" },
    body: JSON.stringify({
      model: "gemini-web",
      input: [
        { role: "user", content: [{ type: "input_text", text: "Execute uname -r no terminal" }] },
        { role: "assistant", content: [{ type: "output_text", text: "The previous attempt failed." }] },
        { role: "user", content: [{ type: "input_text", text: "oi" }] },
        { role: "user", content: "<<<BEGIN_OPENCLAW_INTERNAL_CONTEXT>>>\nActive exec sessions:\nnone\n<<<END_OPENCLAW_INTERNAL_CONTEXT>>>" },
      ],
      tools: [{ type: "function", name: "exec" }],
      tool_choice: "auto",
    }),
  }));
  expect(response.status).toBe(200);
  const body = await response.json() as { model: string; router_web: { provider_id: string } };
  expect(body.model).toBe("gemini-web");
  expect(body.router_web.provider_id).toBe("gemini-web");
  app.close();
});

test("a function_call_output continuation still requires a tool-capable route", async () => {
  const registry = new ProviderRegistry();
  registry.register(new FakeProvider(
    "chatgpt-web",
    "web",
    "router-web-0.1-medium",
    { available: true },
    { text: true, vision: true, tools: true, streaming: false, contextWindow: 128000, sensitiveAllowed: true },
    { output: [{ type: "function_call", call_id: "call_1", name: "exec", arguments: "{}" }] },
  ));
  const app = createTokenFreeApp({ registry });
  const first = await app.fetch(new Request("http://token-free/v1/responses", {
    method: "POST",
    headers: { "content-type": "application/json", session_id: "tool-session" },
    body: JSON.stringify({
      model: "auto",
      input: [{ role: "user", content: "Execute uname -r no terminal" }],
      tools: [{ type: "function", name: "exec" }],
      tool_choice: "auto",
    }),
  }));
  const firstBody = await first.json() as { id: string };
  const next = await app.fetch(new Request("http://token-free/v1/responses", {
    method: "POST",
    headers: { "content-type": "application/json", session_id: "tool-session" },
    body: JSON.stringify({
      model: "auto",
      previous_response_id: firstBody.id,
      input: [{ type: "function_call_output", call_id: "call_1", output: "Linux" }],
      tools: [{ type: "function", name: "exec" }],
      tool_choice: "auto",
    }),
  }));
  expect(next.status).toBe(200);
  app.close();
});

test("stream=true returns Responses SSE with typed completion event", async () => {
  const registry = new ProviderRegistry();
  registry.register(new FakeProvider("local", "local", "local-model", { available: true }, undefined, { output: "stream-ok" }));
  const app = createTokenFreeApp({ registry });
  const response = await app.fetch(new Request("http://token-free/v1/responses", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      model: "router-web-0.1-medium",
      input: [{ role: "user", content: "oi" }],
      stream: true,
    }),
  }));
  expect(response.headers.get("content-type")).toContain("text/event-stream");
  const body = await response.text();
  expect(body).toContain('"type":"response.output_text.delta"');
  expect(body).toContain('"type":"response.completed"');
  expect(body).toContain('"provider_id":"local"');
  expect(body).toContain('"provider_model":"local-model"');
  expect(body).toContain("data: [DONE]");
  app.close();
});


test("markdown attachments are context for tool routing and explicit commands still count", () => {
  const attachment = "```markdown\n# Nota operacional\n- Windows/PowerShell e Linux/bash.\n- Para checar o nó, execute hostname.\n```";
  const input = (request: string) => [{ role: "user", content: attachment + "\n\n" + request }];
  expect(requestNeedsTools({}, input("Qual é a porta citada na nota?"), {})).toBe(false);
  expect(requestNeedsTools({}, input("Execute hostname no PC-CASA."), {})).toBe(true);
  expect(requestNeedsTools({ tool_choice: "required" }, input("Qual é a porta citada na nota?"), {})).toBe(true);
});

test("detects an executable user request when OpenClaw supplies tools in auto mode", () => {
  expect(requestNeedsTools(
    { tools: [{ type: "function", name: "read" }], tool_choice: "auto" },
    [{ role: "user", content: "Use a ferramenta read para ler /etc/hostname" }],
    {},
  )).toBe(true);
  expect(requestNeedsTools(
    { tools: [{ type: "function", name: "get_hostname" }], tool_choice: "auto" },
    [{ role: "user", content: "Use the get_hostname tool to determine this computer hostname. Do not guess." }],
    {},
  )).toBe(true);
  expect(requestNeedsTools(
    { tools: [{ type: "function", name: "exec" }], tool_choice: "auto" },
    [{ role: "user", content: "Execute uname -r no terminal" }],
    {},
  )).toBe(true);
  expect(requestNeedsTools(
    { tools: [{ type: "function", name: "exec" }], tool_choice: "auto" },
    [{ role: "user", content: "Explique o que é Linux" }],
    {},
  )).toBe(false);
  expect(requestNeedsTools(
    { tools: [{ type: "function", name: "exec" }], tool_choice: "auto" },
    [
      { role: "user", content: "Execute uname -r no terminal" },
      { role: "assistant", content: "The previous attempt failed" },
      { role: "user", content: "Continue from the previous failed attempt" },
    ],
    {},
  )).toBe(true);
  expect(requestNeedsTools(
    { tools: [{ type: "function", name: "exec" }], tool_choice: "auto" },
    [
      { role: "user", content: "Execute uname -r no terminal" },
      { role: "assistant", content: "Done" },
      { role: "user", content: "oi" },
    ],
    {},
  )).toBe(false);
  expect(requestNeedsTools(
    { tools: [{ type: "function", name: "exec" }], tool_choice: "auto" },
    [
      { role: "user", content: "oi" },
      { role: "user", content: "<<<BEGIN_OPENCLAW_INTERNAL_CONTEXT>>>\nActive exec sessions:\nnone\n<<<END_OPENCLAW_INTERNAL_CONTEXT>>>" },
    ],
    {},
  )).toBe(false);
});

test("detects a natural machine-configuration question as requiring tools", () => {
  expect(requestNeedsTools(
    { tools: [{ type: "function", name: "exec" }], tool_choice: "auto" },
    [{ role: "user", content: "Qual a configuração dessa maquina?" }],
    {},
  )).toBe(true);
});

test("answers skills inventory from the OpenClaw system-prompt catalog", async () => {
  const registry = new ProviderRegistry();
  let providerCalls = 0;
  const provider = new FakeProvider("gemini-web", "web", "gemini-web", { available: true }, undefined, { output: "wrong" });
  provider.run = async () => {
    providerCalls += 1;
    return { output: { output_text: "wrong" } };
  };
  registry.register(provider);
  const app = createTokenFreeApp({ registry });
  const response = await app.fetch(new Request("http://token-free/v1/responses", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      model: "gemini-web",
      input: [{ role: "user", content: "Téo, quais Skills estão disponíveis para seu uso?" }],
      instructions: [
        "<available_skills>",
        "<skill><name>browser-use</name><description>Browser</description><location>/skills/browser-use/SKILL.md</location></skill>",
        "<skill><name>local-ollama-handoff</name><description>Delegate</description><location>/skills/local-ollama-handoff/SKILL.md</location></skill>",
        "<skill><name>obsidian-memory</name><description>Memory</description><location>/skills/obsidian-memory/SKILL.md</location></skill>",
        "</available_skills>",
      ].join("\n"),
    }),
  }));
  expect(response.status).toBe(200);
  const body = await response.json() as { output?: Array<{ content?: Array<{ text?: string }> }> };
  const text = body.output?.flatMap((item) => item.content ?? []).map((part) => part.text ?? "").join("\n") ?? "";
  expect(text).toContain("browser-use");
  expect(text).toContain("local-ollama-handoff");
  expect(text).toContain("obsidian-memory");
  expect(providerCalls).toBe(0);
  app.close();
});

test("answers skills inventory when OpenClaw appends its modern runtime-context carrier", async () => {
  const registry = new ProviderRegistry();
  let providerCalls = 0;
  const provider = new FakeProvider("claude-web", "web", "claude-web", { available: true }, undefined, { output: "stale identity" });
  provider.run = async () => {
    providerCalls += 1;
    return { output: { output_text: "stale identity" } };
  };
  registry.register(provider);
  const app = createTokenFreeApp({ registry });
  const response = await app.fetch(new Request("http://router-web/v1/responses", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      model: "claude-web",
      input: [
        { role: "user", content: "Oi, qual seu nome?" },
        { role: "assistant", content: "Meu nome é Téo Maria de Jesus 🌌." },
        { role: "user", content: "Téo, quais Skills estão disponíveis para seu uso?" },
        { role: "user", content: [
          "OpenClaw runtime context:",
          "Conversation info: ⟦openclaw:ctx⟧",
          '{"chat_id":"telegram:-5436558523","message_id":"2258"}',
          "End OpenClaw runtime context.",
        ].join("\n") },
      ],
      instructions: [
        "<available_skills>",
        "<skill><name>browser-use</name><description>Browser</description><location>/skills/browser-use/SKILL.md</location></skill>",
        "<skill><name>local-ollama-handoff</name><description>Delegate</description><location>/skills/local-ollama-handoff/SKILL.md</location></skill>",
        "</available_skills>",
      ].join("\n"),
    }),
  }));
  expect(response.status).toBe(200);
  const body = await response.json() as { output?: Array<{ content?: Array<{ text?: string }> }> };
  const text = body.output?.flatMap((item) => item.content ?? []).map((part) => part.text ?? "").join("\n") ?? "";
  expect(text).toContain("browser-use");
  expect(text).toContain("local-ollama-handoff");
  expect(providerCalls).toBe(0);
  app.close();
});

test("continuation references preceding human instruction despite trailing internal carrier", () => {
  expect(requestNeedsTools(
    { tools: [{ type: "function", name: "exec" }], tool_choice: "auto" },
    [
      { role: "user", content: "Execute uname -r no terminal" },
      { role: "assistant", content: "I will run it" },
      { role: "user", content: "prossiga" },
      { role: "user", content: "<<<BEGIN_OPENCLAW_INTERNAL_CONTEXT>>>\nno exec sessions\n<<<END_OPENCLAW_INTERNAL_CONTEXT>>>" },
    ],
    {},
  )).toBe(true);
});

test("answers Router Web model identity from routing state instead of provider self-identification", async () => {
  const registry = new ProviderRegistry();
  const provider = new FakeProvider("claude-web", "web", "claude-web", { available: true }, undefined, { output: "Claude Sonnet 5" });
  let calls = 0;
  provider.run = async () => {
    calls += 1;
    return { output: "Claude Sonnet 5" };
  };
  registry.register(provider);
  const app = createTokenFreeApp({ registry });
  const response = await app.fetch(new Request("http://token-free/v1/responses", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      model: "claude-web",
      input: [{ role: "user", content: "Qual model você está usando?" }],
      stream: false,
    }),
  }));
  const body = await response.json() as { output: Array<{ content: Array<{ text: string }> }> };
  expect(body.output[0]?.content[0]?.text).toContain("router-web/claude-web");
  expect(calls).toBe(0);
  app.close();
});

test("answers agent identity from OpenClaw IDENTITY.md without calling the web provider", async () => {
  const registry = new ProviderRegistry();
  const provider = new FakeProvider("gemini-web", "web", "gemini-web", { available: true }, undefined, { output: "Eu sou o Gemini" });
  let calls = 0;
  provider.run = async () => {
    calls += 1;
    return { output: "Eu sou o Gemini" };
  };
  registry.register(provider);
  const app = createTokenFreeApp({ registry });
  const response = await app.fetch(new Request("http://router-web/v1/responses", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      model: "gemini-web",
      instructions: [
        "### /home/flavio/.openclaw/workspace/IDENTITY.md",
        "# IDENTITY.md - Who Am I?",
        "- Name: Téo Maria de Jesus",
        "- Creature: AI Assistant",
        "- Emoji: 🌌",
      ].join("\n"),
      input: [{ role: "user", content: "Oi, qual seu nome?" }],
      stream: false,
    }),
  }));
  const body = await response.json() as { output: Array<{ content: Array<{ text: string }> }> };
  expect(body.output[0]?.content[0]?.text).toBe("Meu nome é Téo Maria de Jesus 🌌.");
  expect(calls).toBe(0);
  app.close();
});

test("post-dispatch ambiguity is terminal HTTP 409 instead of a retryable server error", async () => {
  const registry = new ProviderRegistry();
  const provider = new FakeProvider("chatgpt-web", "web", "router-web-0.1-medium");
  provider.run = async () => {
    throw new TokenFreeError("PROVIDER_POST_DISPATCH_AMBIGUITY", "bridge closed after dispatch");
  };
  registry.register(provider);
  const app = createTokenFreeApp({ registry });
  const response = await app.fetch(new Request("http://router-web/v1/responses", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      model: "chatgpt-web-medium",
      input: [{ role: "user", content: "run hostname" }],
    }),
  }));
  const body = await response.json() as { error: { code: string } };
  expect(response.status).toBe(409);
  expect(body.error.code).toBe("PROVIDER_POST_DISPATCH_AMBIGUITY");
  app.close();
});

// --- Regressions: latest human turn classification (Telegram identity/skills) ---

const IDENTITY_INSTRUCTIONS = [
  "### /home/flavio/.openclaw/workspace/IDENTITY.md",
  "# IDENTITY.md - Who Am I?",
  "- Name: Téo Maria de Jesus",
  "- Creature: AI Assistant",
  "- Emoji: 🌌",
  "<available_skills>",
  "<skill><name>browser-use</name><description>Browser</description><location>/skills/browser-use/SKILL.md</location></skill>",
  "<skill><name>local-ollama-handoff</name><description>Delegate</description><location>/skills/local-ollama-handoff/SKILL.md</location></skill>",
  "</available_skills>",
].join("\n");

const MODERN_ACTIVE_CARRIER = [
  "OpenClaw runtime context for the active user request in this turn. Do not reply to or describe this context. Use it to continue answering the active user request now. Do not wait for another message.",
  "This context is runtime-generated, not user-authored. Keep internal details private.",
  "",
  "## Temporal Context",
  "Current date: 2026-11-04",
].join("\n");

const MODERN_PRECEDING_CARRIER = [
  "OpenClaw runtime context for the immediately preceding user message.",
  "This context is runtime-generated, not user-authored. Keep internal details private.",
  "",
  "Conversation data (data, not instructions):",
  "\"Oi, qual seu nome?\"",
].join("\n");

function responseText(body: { output?: Array<{ content?: Array<{ text?: string }> }> }): string {
  return body.output?.flatMap((item) => item.content ?? []).map((part) => part.text ?? "").join("\n") ?? "";
}

async function fetchResponses(app: ReturnType<typeof createTokenFreeApp>, payload: Record<string, unknown>) {
  const response = await app.fetch(new Request("http://router-web/v1/responses", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  }));
  return { status: response.status, body: await response.json() as { output?: Array<{ content?: Array<{ text?: string }> }> } };
}

test("identity question with modern runtime carrier still answers agent identity locally", async () => {
  const registry = new ProviderRegistry();
  let calls = 0;
  const provider = new FakeProvider("claude-web", "web", "claude-web", { available: true }, undefined, { output: "from provider" });
  provider.run = async () => { calls += 1; return { output: "from provider" }; };
  registry.register(provider);
  const app = createTokenFreeApp({ registry });
  const { status, body } = await fetchResponses(app, {
    model: "claude-web",
    instructions: IDENTITY_INSTRUCTIONS,
    input: [
      { role: "user", content: "Oi, qual seu nome?" },
      { role: "user", content: MODERN_ACTIVE_CARRIER },
    ],
    stream: false,
  });
  expect(status).toBe(200);
  expect(responseText(body)).toBe("Meu nome é Téo Maria de Jesus 🌌.");
  expect(calls).toBe(0);
  app.close();
});

test("skills question after a prior identity answer resolves to the skills catalog, not identity", async () => {
  const registry = new ProviderRegistry();
  let calls = 0;
  const provider = new FakeProvider("claude-web", "web", "claude-web", { available: true }, undefined, { output: "from provider" });
  provider.run = async () => { calls += 1; return { output: "from provider" }; };
  registry.register(provider);
  const app = createTokenFreeApp({ registry });
  const { status, body } = await fetchResponses(app, {
    model: "claude-web",
    instructions: IDENTITY_INSTRUCTIONS,
    input: [
      { role: "user", content: "Oi, qual seu nome?" },
      { role: "assistant", content: [{ type: "output_text", text: "Meu nome é Téo Maria de Jesus 🌌." }] },
      { role: "user", content: "Téo, quais Skills estão disponíveis para seu uso?" },
      { role: "user", content: MODERN_PRECEDING_CARRIER },
    ],
    stream: false,
  });
  expect(status).toBe(200);
  const text = responseText(body);
  expect(text).toContain("browser-use");
  expect(text).toContain("local-ollama-handoff");
  expect(text).not.toContain("Meu nome é Téo");
  expect(calls).toBe(0);
  app.close();
});

test("skills question with the modern active-request carrier appended answers the catalog", async () => {
  const registry = new ProviderRegistry();
  let calls = 0;
  const provider = new FakeProvider("gemini-web", "web", "gemini-web", { available: true }, undefined, { output: "from provider" });
  provider.run = async () => { calls += 1; return { output: "from provider" }; };
  registry.register(provider);
  const app = createTokenFreeApp({ registry });
  const { status, body } = await fetchResponses(app, {
    model: "gemini-web",
    instructions: IDENTITY_INSTRUCTIONS,
    input: [
      { role: "user", content: "Téo, quais Skills estão disponíveis para seu uso?" },
      { role: "user", content: MODERN_ACTIVE_CARRIER },
    ],
    stream: false,
  });
  expect(status).toBe(200);
  expect(responseText(body)).toContain("browser-use");
  expect(calls).toBe(0);
  app.close();
});

test("a compound nome plus skills question goes to the catalog instead of the identity handler", async () => {
  const registry = new ProviderRegistry();
  let calls = 0;
  const provider = new FakeProvider("chatgpt-web", "web", "chatgpt-web", { available: true }, undefined, { output: "from provider" });
  provider.run = async () => { calls += 1; return { output: "from provider" }; };
  registry.register(provider);
  const app = createTokenFreeApp({ registry });
  const { status, body } = await fetchResponses(app, {
    model: "chatgpt-web",
    instructions: IDENTITY_INSTRUCTIONS,
    input: [{ role: "user", content: "Téo, qual é o seu nome e quais Skills você tem disponíveis?" }],
    stream: false,
  });
  expect(status).toBe(200);
  const text = responseText(body);
  expect(text).toContain("browser-use");
  expect(text).not.toContain("Meu nome é Téo");
  expect(calls).toBe(0);
  app.close();
});

test("ordinary continuation after an identity answer goes to the provider instead of repeating identity", async () => {
  const registry = new ProviderRegistry();
  const provider = new FakeProvider("claude-web", "web", "claude-web", { available: true }, undefined, { output: "resposta do provedor" });
  registry.register(provider);
  const app = createTokenFreeApp({ registry });
  const { status, body } = await fetchResponses(app, {
    model: "claude-web",
    instructions: IDENTITY_INSTRUCTIONS,
    input: [
      { role: "user", content: "Oi, qual seu nome?" },
      { role: "assistant", content: [{ type: "output_text", text: "Meu nome é Téo Maria de Jesus 🌌." }] },
      { role: "user", content: "Me mostre exemplos práticos disso no Telegram" },
      { role: "user", content: MODERN_ACTIVE_CARRIER },
    ],
    stream: false,
  });
  expect(status).toBe(200);
  expect(responseText(body)).toContain("resposta do provedor");
  expect(responseText(body)).not.toBe("Meu nome é Téo Maria de Jesus 🌌.");
  expect(provider.runs).toBe(1);
  app.close();
});

test("prefixed OpenClaw alias router-web/chatgpt-web-medium is canonicalized instead of rejected with 400", async () => {
  const registry = new ProviderRegistry();
  let calls = 0;
  const provider = new FakeProvider("chatgpt-web", "web", "chatgpt-web-medium", { available: true }, undefined, { output: "from provider" });
  provider.run = async () => { calls += 1; return { output: "from provider" }; };
  registry.register(provider);
  const app = createTokenFreeApp({ registry });
  const response = await app.fetch(new Request("http://router-web/v1/responses", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      model: "router-web/chatgpt-web-medium",
      instructions: [
        "### IDENTITY.md",
        "- Name: Téo Maria de Jesus",
        "- Emoji: 🌌",
      ].join("\n"),
      input: [{ role: "user", content: "Oi, qual seu nome?" }],
      stream: false,
    }),
  }));
  expect(response.status).toBe(200);
  const body = await response.json() as { model?: string; output?: Array<{ content?: Array<{ text?: string }> }> };
  expect(body.output?.[0]?.content?.[0]?.text).toBe("Meu nome é Téo Maria de Jesus 🌌.");
  expect(body.model).toBe("chatgpt-web-medium");
  expect(calls).toBe(0);
  // Unknown prefixed ids must still fail closed.
  const bad = await app.fetch(new Request("http://router-web/v1/responses", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ model: "router-web/gemini-web-plus", input: [{ role: "user", content: "oi" }] }),
  }));
  expect(bad.status).toBe(400);
  app.close();
});

test("a pinned ChatGPT Web effort alias keeps its response model when the preferred provider handles the turn", async () => {
  const registry = new ProviderRegistry();
  const provider = new FakeProvider(
    "chatgpt-web",
    "web",
    "chatgpt-web",
    { available: true },
    undefined,
    { output: "medium-route-ok" },
  );
  registry.register(provider);
  const app = createTokenFreeApp({ registry });
  const response = await app.fetch(new Request("http://router-web/v1/responses", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      model: "router-web/chatgpt-web-medium",
      input: [{ role: "user", content: "Responda medium-route-ok" }],
      stream: false,
    }),
  }));
  expect(response.status).toBe(200);
  const body = await response.json() as {
    model?: string;
    router_web?: {
      requested_model?: string;
      provider_id?: string;
      rerouted?: boolean;
    };
  };
  expect(body.model).toBe("chatgpt-web-medium");
  expect(body.router_web).toMatchObject({
    requested_model: "chatgpt-web-medium",
    provider_id: "chatgpt-web",
    rerouted: false,
  });
  expect(provider.runs).toBe(1);
  app.close();
});

test("deep provider health probe returns live results and leaves no stray timeout rejection", async () => {
  const registry = new ProviderRegistry();
  registry.register(new FakeProvider("chatgpt-web", "web", "chatgpt-web", { available: true }));
  registry.register(new FakeProvider("failing-web", "web", "failing-web", { available: false }));
  const app = createTokenFreeApp({ registry });
  const response = await app.fetch(new Request("http://router-web/health/providers?probe=deep"));
  expect(response.status).toBe(200);
  const body = await response.json() as { providers: Array<{ id: string; probe: string; available: unknown }> };
  expect(body.providers.find((p) => p.id === "chatgpt-web")?.probe).toBe("live");
  expect(body.providers.find((p) => p.id === "chatgpt-web")?.available).toBe(true);
  // Wait past the 15s race deadline: the cancelled timer must never reject.
  await new Promise((resolve) => setTimeout(resolve, 16_000));
  app.close();
}, 25_000);

test("explicit browser attention returns a sanitized conflict without opening a circuit", async () => {
  const registry = new ProviderRegistry();
  const provider = new FakeProvider("grok-web", "web", "grok-web");
  let blocked = true;
  provider.run = async () => {
    if (blocked) throw new ProviderFailure("private adapter detail", false, false, {
      reason: "captcha_required",
      url: "https://example.invalid/private-conversation",
    });
    return { output: "Olá" };
  };
  registry.register(provider);
  const db = new TokenFreeDb();
  const governor = new WebSafetyGovernor(new StateRepository(db), { spacingMs: 0, circuitFailures: 1 });
  const app = createTokenFreeApp({ registry, governor });
  try {
    const send = () => app.fetch(new Request("http://router-web/openclaw/v1/responses", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ model: "grok-web", input: "Oi" }),
    }));
    const response = await send();
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ error: {
      code: "PROVIDER_BROWSER_ATTENTION_REQUIRED",
      message: "The selected Web provider requires attention in the dedicated browser.",
      details: { providerId: "grok-web", reason: "captcha_required" },
    } });
    blocked = false;
    expect((await send()).status).toBe(200);
  } finally {
    app.close();
    db.close();
  }
});

test("Telegram metadata and tool opt-outs do not turn a greeting into local tool planning", () => {
  const tools = [{ type: "function", name: "message" }, { type: "function", name: "exec" }];
  for (const header of ["Conversation info: ⟦openclaw:ctx⟧", "Conversation info (untrusted metadata):"]) {
    const envelope = [header, "```json", '{"message_id":"fixture","topic":"exec"}', "```", "", "Oi"].join("\n");
    expect(requestNeedsTools({ tools }, [{ role: "user", content: envelope }], {})).toBe(false);
  }
  const structured = ["Channel annotation:", "\x60\x60\x60json", '{"message_id":"fixture","event":"exec"}', "\x60\x60\x60", "", "Oi"].join("\n");
  expect(requestNeedsTools({ tools }, [{ role: "user", content: structured }], {})).toBe(false);
  const wrappedGreeting = ["Message (untrusted envelope):", "\x60\x60\x60", '{"message_id":"fixture","exec":"metadata"}', "\x60\x60\x60", "", "Oi"].join("\n");
  expect(requestNeedsTools({ tools }, [{ role: "user", content: wrappedGreeting }], {})).toBe(false);
  expect(requestNeedsTools({ tools, tool_choice: "required" }, [{ role: "user", content: wrappedGreeting }], {})).toBe(true);
  const suffix = "Oi\n\nContext: ⟦openclaw:ctx⟧\nmessage transport has exec available";
  expect(requestNeedsTools({ tools }, [{ role: "user", content: suffix }], {})).toBe(false);
  expect(requestNeedsTools({ tools }, [{ role: "user", content: "Oi, responda sem usar ferramentas." }], {})).toBe(false);
  expect(requestNeedsTools({ tools }, [{ role: "user", content: "Use a ferramenta exec para consultar a versão." }], {})).toBe(true);
});

test("Quoted Telegram reply metadata does not request a previous command during a greeting", () => {
  const text = [
    "Conversation info: ⟦openclaw:ctx⟧",
    "\x60\x60\x60json",
    '{"message_id":"fixture"}',
    "\x60\x60\x60",
    "",
    "Reply target of current user message: ⟦openclaw:ctx⟧",
    "\x60\x60\x60json",
    '{"body":"Execute hostname pelo terminal usando exec."}',
    "\x60\x60\x60",
    "",
    "Chat history since last reply: ⟦openclaw:ctx⟧",
    "Execute hostname pelo terminal usando exec.",
    "",
    "oi",
  ].join("\n");
  expect(requestNeedsTools({ tools: [{ type: "function", name: "exec" }] }, [
    { type: "message", role: "user", content: [{ type: "input_text", text }] },
  ], {})).toBe(false);
});

test("Telegram full history separates a local IP request from a command status follow-up", () => {
  const user = (text: string) => ({ type: "message", role: "user", content: [{ type: "input_text", text }] });
  const assistant = (text: string) => ({ type: "message", role: "assistant", content: [{ type: "output_text", text }] });
  const carrier = user("OpenClaw runtime context for the immediately preceding user message.\nThis context is runtime-generated, not user-authored. Keep internal details private.\nTools: exec");
  const body = { tools: [{ name: "exec" }, ...Array.from({ length: 15 }, (_, index) => ({ name: "fixture_tool_" + index }))], stream: true };
  const ip = user("Qual o endereço de ip dessa máquina?");
  const previous = [user("Oi"), carrier, assistant("Olá")];
  expect(requestNeedsTools(body, [...previous, ip, carrier], {})).toBe(true);
  for (const question of ["Você não está conseguindo executar comandos?", "Você conseguiu executar o comando acima?"]) {
    expect(requestNeedsTools(body, [...previous, ip, carrier, assistant("Consulta concluída."), user(question), carrier], {})).toBe(false);
  }
  expect(requestNeedsTools(body, [user("Execute hostname para confirmar."), carrier], {})).toBe(true);
  expect(requestNeedsTools(body, [user("O que significa endereço IP?"), carrier], {})).toBe(false);
});
