import { expect, test } from "bun:test";
import { TokenFreeDb } from "../../src/storage/db";
import { IdempotencyStore } from "../../src/tools/idempotency";

test("returns cached result and prevents duplicate side effect", () => {
  const db = new TokenFreeDb();
  const idempotency = new IdempotencyStore(db);
  let sideEffects = 0;
  const request = { tool: "write", args: { path: "a", content: "x" } };
  const first = idempotency.acquire("req-1", request);
  if (first.state === "new") {
    sideEffects += 1;
    idempotency.complete("req-1", { ok: true });
  }
  const second = idempotency.acquire("req-1", request);
  expect(second.state).toBe("cached");
  expect(sideEffects).toBe(1);
});

test("rejects same request id with different arguments", () => {
  const db = new TokenFreeDb();
  const idempotency = new IdempotencyStore(db);
  idempotency.acquire("req-1", { value: 1 });
  expect(() => idempotency.acquire("req-1", { value: 2 })).toThrow();
});
