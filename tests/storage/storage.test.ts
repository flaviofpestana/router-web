import { expect, test } from "bun:test";
import { TokenFreeDb, assertSecretFree } from "../../src/storage/db";
import { StateRepository } from "../../src/storage/state";

test("rejects credential-shaped persistence", () => {
  expect(() => assertSecretFree({ nested: { authorization: "secret" } })).toThrow();
  expect(() => assertSecretFree({ cookie: "secret" })).toThrow();
  expect(() => assertSecretFree({ apiKey: "secret" })).toThrow();
});

test("cooldown persists across database reopen", () => {
  const path = `${process.cwd()}/tests/tmp-state-${Date.now()}.sqlite`;
  const first = new TokenFreeDb(path);
  new StateRepository(first).setCooldown("web", 123456, "test");
  first.close();
  const second = new TokenFreeDb(path);
  expect(new StateRepository(second).cooldownUntil("web")).toBe(123456);
  second.close();
  Bun.file(path).delete();
});
