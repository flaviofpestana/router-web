import { expect, test } from "bun:test";
import { AdaptiveRouter } from "../../src/core/router";
import { TokenFreeEngine } from "../../src/core/engine";
import { ProviderRegistry } from "../../src/providers/contracts";
import { WebSafetyGovernor } from "../../src/providers/web/governor";
import { TokenFreeDb } from "../../src/storage/db";
import { StateRepository } from "../../src/storage/state";
import { FakeProvider } from "../helpers/fake-provider";
import { ProviderFailure, TokenFreeError } from "../../src/core/errors";

test("engine fails over from one Web provider to another before API", async () => {
  const db = new TokenFreeDb();
  const state = new StateRepository(db);
  const registry = new ProviderRegistry();
  const failing = new FakeProvider("web-a", "web");
  failing.run = async () => { throw new Error("boom"); };
  const succeeding = new FakeProvider("web-b", "web", "web-b-model", { available: true }, undefined, { output: "web-b-ok" });
  registry.register(failing);
  registry.register(succeeding);
  registry.register(new FakeProvider("api", "api"));
  const router = new AdaptiveRouter(registry, state, () => 1_000);
  const governor = new WebSafetyGovernor(state, { spacingMs: 0, retries: 0, now: () => 1_000, sleep: async () => {} });
  const engine = new TokenFreeEngine(router, registry, state, governor);
  const result = await engine.run({ input: "hello" }, { taskId: "t", turnId: "u", agentId: "teo", privacyClass: "normal" }, { privacyClass: "normal" });
  expect(result.providerId).toBe("web-b");
  expect(result.result.output).toBe("web-b-ok");
});

test("engine never unpins an explicitly selected provider", async () => {
  const db = new TokenFreeDb();
  const state = new StateRepository(db);
  const registry = new ProviderRegistry();
  registry.register(new FakeProvider(
    "gemini-web",
    "web",
    "gemini-web",
    { available: true },
    { text: true, vision: false, tools: false, streaming: false, contextWindow: 128000, sensitiveAllowed: true },
  ));
  registry.register(new FakeProvider(
    "chatgpt-web",
    "web",
    "chatgpt-web",
    { available: true },
    { text: true, vision: true, tools: true, streaming: false, contextWindow: 128000, sensitiveAllowed: true },
    { output: "should-not-run" },
  ));
  const router = new AdaptiveRouter(registry, state, () => 1_000);
  const governor = new WebSafetyGovernor(state, { spacingMs: 0, retries: 0, now: () => 1_000, sleep: async () => {} });
  const engine = new TokenFreeEngine(router, registry, state, governor);
  await expect(engine.run(
    { input: "execute uname", tools: [{ type: "function", name: "exec" }] },
    { taskId: "t", turnId: "u", agentId: "teo", privacyClass: "normal" },
    { privacyClass: "normal", requiresTools: true, preferredProviderId: "gemini-web" },
  )).rejects.toMatchObject({ code: "ROUTER_SELECTED_ROUTE_INCOMPATIBLE" });
  db.close();
});

test("engine reports a compatible pinned provider in cooldown as temporarily unavailable", async () => {
  const db = new TokenFreeDb();
  const state = new StateRepository(db);
  const registry = new ProviderRegistry();
  const provider = new FakeProvider("chatgpt-web", "web", "chatgpt-web");
  registry.register(provider);
  state.setCooldown("chatgpt-web", 60_000, "temporary bridge failure");
  const router = new AdaptiveRouter(registry, state, () => 1_000);
  const governor = new WebSafetyGovernor(state, { spacingMs: 0, retries: 0, now: () => 1_000, sleep: async () => {} });
  const engine = new TokenFreeEngine(router, registry, state, governor);

  await expect(engine.run(
    { input: "hello", tools: [{ type: "function", name: "exec" }] },
    { taskId: "t", turnId: "u", agentId: "teo", privacyClass: "normal" },
    { privacyClass: "normal", requiresTools: true, preferredProviderId: "chatgpt-web" },
  )).rejects.toMatchObject({ code: "ROUTER_NO_ELIGIBLE_ROUTE" });
  expect(provider.runs).toBe(0);
  db.close();
});

test("engine preserves a sole provider context overflow so OpenClaw can compact", async () => {
  const db = new TokenFreeDb();
  const state = new StateRepository(db);
  const registry = new ProviderRegistry();
  const provider = new FakeProvider("chatgpt-web", "web", "chatgpt-web");
  provider.run = async () => {
    throw new ProviderFailure(
      "ChatGPT Web bridge failed: This task is estimated at 91,841 input tokens, which exceeds the 90,000-token context window for this ChatGPT Web model.",
      false,
      true,
    );
  };
  registry.register(provider);
  const router = new AdaptiveRouter(registry, state, () => 1_000);
  const governor = new WebSafetyGovernor(state, { spacingMs: 0, retries: 0, now: () => 1_000, sleep: async () => {} });
  const engine = new TokenFreeEngine(router, registry, state, governor);

  await expect(engine.run(
    { input: "hello" },
    { taskId: "t", turnId: "u", agentId: "teo", privacyClass: "normal" },
    { privacyClass: "normal" },
  )).rejects.toMatchObject({
    code: "PROVIDER_CONTEXT_OVERFLOW",
  });
  db.close();
});

test("engine preserves post-dispatch ambiguity so OpenClaw cannot replay a Web request", async () => {
  const db = new TokenFreeDb();
  const state = new StateRepository(db);
  const registry = new ProviderRegistry();
  const provider = new FakeProvider("chatgpt-web", "web", "chatgpt-web");
  provider.run = async () => {
    throw new TokenFreeError(
      "PROVIDER_POST_DISPATCH_AMBIGUITY",
      "bridge closed after dispatch",
    );
  };
  registry.register(provider);
  const router = new AdaptiveRouter(registry, state, () => 1_000);
  const governor = new WebSafetyGovernor(state, { spacingMs: 0, retries: 0, now: () => 1_000, sleep: async () => {} });
  const engine = new TokenFreeEngine(router, registry, state, governor);

  await expect(engine.run(
    { input: "run hostname" },
    { taskId: "t", turnId: "u", agentId: "teo", privacyClass: "normal" },
    { privacyClass: "normal" },
  )).rejects.toMatchObject({ code: "PROVIDER_POST_DISPATCH_AMBIGUITY" });
  db.close();
});

test("auto stops after ambiguous dispatch even when other Web and API routes are available", async () => {
  const db = new TokenFreeDb();
  const state = new StateRepository(db);
  const registry = new ProviderRegistry();
  const first = new FakeProvider("web-first", "web");
  first.run = async () => {
    throw new TokenFreeError("PROVIDER_POST_DISPATCH_AMBIGUITY", "response lost after submission");
  };
  const second = new FakeProvider("web-second", "web");
  const api = new FakeProvider("api", "api");
  registry.register(first);
  registry.register(second);
  registry.register(api);
  const engine = new TokenFreeEngine(
    new AdaptiveRouter(registry, state), registry, state,
    new WebSafetyGovernor(state, { spacingMs: 0 }),
  );
  try {
    await expect(engine.run(
      { input: "perform the authorized action" },
      { taskId: "t", turnId: "u", agentId: "teo", privacyClass: "normal" },
      { privacyClass: "normal" },
    )).rejects.toMatchObject({ code: "PROVIDER_POST_DISPATCH_AMBIGUITY" });
    expect(second.runs).toBe(0);
    expect(api.runs).toBe(0);
  } finally {
    db.close();
  }
});
