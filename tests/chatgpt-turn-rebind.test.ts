import { describe, expect, test } from "bun:test";
import {
  chatGptConflictingUserTurnIdentity,
  chatGptReboundTurnIdentity,
} from "../vendor/codex-chatgpt-web/src/adapters/chatgpt-web/browser-worker";

describe("ChatGPT assistant turn rebinding", () => {
  test("allows the matching grouped user identity during legacy-to-group hydration", () => {
    const rebound = chatGptReboundTurnIdentity(
      ["legacy-user", "legacy-assistant"],
      "legacy-assistant",
      ["group:assistant:turn-123"],
    );

    expect(rebound).toBe("group:assistant:turn-123");
    expect(chatGptConflictingUserTurnIdentity(
      ["legacy-user", "legacy-assistant"],
      ["group:user:turn-123"],
      rebound,
    )).toBeUndefined();
  });

  test("still rejects a genuinely new grouped user turn", () => {
    expect(chatGptConflictingUserTurnIdentity(
      ["group:user:turn-123", "group:assistant:turn-123"],
      ["group:user:turn-123", "group:user:turn-456"],
      "group:assistant:turn-123",
    )).toBe("group:user:turn-456");
  });

  test("rejects a new user identity when no coherent grouped rebound exists", () => {
    expect(chatGptConflictingUserTurnIdentity(
      ["legacy-user", "legacy-assistant"],
      ["legacy-user", "other-user"],
      "legacy-assistant",
    )).toBe("other-user");
  });
});
