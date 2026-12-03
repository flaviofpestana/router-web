import { expect, test } from "bun:test";
import { ProviderFailure } from "../../src/core/errors";
import { WebSafetyGovernor } from "../../src/providers/web/governor";
import { TokenFreeDb } from "../../src/storage/db";
import { StateRepository } from "../../src/storage/state";

test("persists cooldown on explicit rate-limit signal", async () => {
  let now = 10_000;
  const db = new TokenFreeDb();
  const state = new StateRepository(db);
  const governor = new WebSafetyGovernor(state, { now: () => now, sleep: async () => {}, rateLimitCooldownMs: 60_000 });
  await expect(governor.run("web", async () => { throw new ProviderFailure("429", true, true); })).rejects.toThrow();
  expect(state.cooldownUntil("web")).toBe(70_000);
  now = 20_000;
  await expect(governor.run("web", async () => "nope")).rejects.toThrow();
});

test("a queued request honors a rate limit raised by its predecessor", async () => {
  const db = new TokenFreeDb();
  const state = new StateRepository(db);
  const governor = new WebSafetyGovernor(state, { spacingMs: 0 });
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  const first = governor.run("web", async () => { await gate; throw new ProviderFailure("429", true, true); });
  let calls = 0;
  const second = governor.run("web", async () => { calls++; return "bad"; });
  release();
  const results = await Promise.allSettled([first, second]);
  expect(results.map(result => result.status)).toEqual(["rejected", "rejected"]);
  expect(calls).toBe(0);
  db.close();
});
