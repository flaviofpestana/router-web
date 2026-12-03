import { describe, expect, test } from "bun:test";
import { AdaptiveRouter } from "../../src/core/router";
import { ProviderRegistry } from "../../src/providers/contracts";
import { TokenFreeDb } from "../../src/storage/db";
import { StateRepository } from "../../src/storage/state";
import { FakeProvider } from "../helpers/fake-provider";

function setup() {
  const db = new TokenFreeDb();
  const state = new StateRepository(db);
  const registry = new ProviderRegistry();
  return { db, state, registry, router: new AdaptiveRouter(registry, state, () => 1_000_000) };
}

describe("AdaptiveRouter", () => {
  test("prefers Web then API then Local", async () => {
    const { registry, router } = setup();
    registry.register(new FakeProvider("local", "local"));
    registry.register(new FakeProvider("api", "api"));
    registry.register(new FakeProvider("web", "web"));
    expect((await router.select({ privacyClass: "normal" })).providerId).toBe("web");
  });

  test("tries another eligible Web before API when first Web is on cooldown", async () => {
    const { registry, router, state } = setup();
    registry.register(new FakeProvider("web-a", "web"));
    registry.register(new FakeProvider("web-b", "web"));
    registry.register(new FakeProvider("api", "api"));
    state.setCooldown("web-a", 2_000_000, "test");
    expect((await router.select({ privacyClass: "normal" })).providerId).toBe("web-b");
  });

  test("falls through to API then Local", async () => {
    const { registry, router } = setup();
    registry.register(new FakeProvider("web", "web", "web-model", { available: false }));
    registry.register(new FakeProvider("api", "api"));
    registry.register(new FakeProvider("local", "local"));
    expect((await router.select({ privacyClass: "normal" })).providerId).toBe("api");
  });

  test("Restricted selects Local only", async () => {
    const { registry, router } = setup();
    registry.register(new FakeProvider("web", "web"));
    registry.register(new FakeProvider("api", "api"));
    registry.register(new FakeProvider("local", "local"));
    expect((await router.select({ privacyClass: "restricted" })).providerId).toBe("local");
  });

  test("preferred provider pins a named Router Web route", async () => {
    const registry = new ProviderRegistry();
    registry.register(new FakeProvider("chatgpt-web", "web", "chatgpt-model"));
    registry.register(new FakeProvider("gemini-web", "web", "gemini-model"));
    const db = new TokenFreeDb();
    const state = new StateRepository(db);
    const router = new AdaptiveRouter(registry, state);
    const candidates = await router.candidates({ privacyClass: "normal", preferredProviderId: "gemini-web" });
    expect(candidates.map((item) => item.providerId)).toEqual(["gemini-web"]);
    db.close();
  });

  test("preferred provider survives a transient false health check when no cooldown is active", async () => {
    const registry = new ProviderRegistry();
    registry.register(new FakeProvider("gemini-web", "web", "gemini-model", { available: false }));
    const db = new TokenFreeDb();
    const state = new StateRepository(db);
    const router = new AdaptiveRouter(registry, state, () => 1_000);
    const candidates = await router.candidates({ privacyClass: "normal", preferredProviderId: "gemini-web" });
    expect(candidates.map((item) => item.providerId)).toEqual(["gemini-web"]);
    db.close();
  });

  test("learning score reorders only inside a family", async () => {
    const { registry, router, state } = setup();
    registry.register(new FakeProvider("web-a", "web"));
    registry.register(new FakeProvider("web-b", "web"));
    registry.register(new FakeProvider("api", "api"));
    state.observe("web-b", "web-b-model", "web", "teo", true, 10);
    state.observe("api", "api-model", "api", "teo", true, 1);
    const candidates = await router.candidates({ privacyClass: "normal" });
    expect(candidates[0]?.providerId).toBe("web-b");
    expect(candidates.findIndex((x) => x.family === "api")).toBeGreaterThan(1);
  });
});
