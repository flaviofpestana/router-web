import { expect, test } from "bun:test";
import { stripBridgeCommentaryPhases } from "../../src/providers/web/chatgpt-web";
import { chatGptReadOnlyContextWarning } from "../../vendor/codex-chatgpt-web/src/adapters/chatgpt-web/prompt";

test("final-answer turns drop the bridge commentary notice instead of leaking it to the user", () => {
  const bridged = {
    status: "completed",
    output: [
      { type: "message", role: "assistant", phase: "commentary", content: [{ type: "output_text", text: "> **Local tools unavailable**\n>\n> internal notice" }] },
      { type: "function_call", call_id: "c1", name: "exec", arguments: "{}" },
      { type: "message", role: "assistant", phase: "final_answer", content: [{ type: "output_text", text: "MEIO-OK" }] },
    ],
  };
  const result = stripBridgeCommentaryPhases(bridged) as typeof bridged;
  expect(result.output.map((item) => (item as Record<string, unknown>).type)).toEqual(["function_call", "message"]);
  const text = JSON.stringify(result.output.at(-1));
  expect(text).toContain("MEIO-OK");
  expect(text).not.toContain("Local tools unavailable");
});

test("legacy bridge output without phases is passed through untouched", () => {
  const legacy = { output: [{ type: "message", role: "assistant", content: [{ type: "output_text", text: "oi" }] }] };
  expect(stripBridgeCommentaryPhases(legacy)).toBe(legacy);
  const commentaryOnly = { output: [{ type: "message", role: "assistant", phase: "commentary", content: [{ type: "output_text", text: "x" }] }] };
  expect(stripBridgeCommentaryPhases(commentaryOnly)).toBe(commentaryOnly);
  expect(stripBridgeCommentaryPhases(null)).toBe(null);
});

test("OpenClaw bridge turns suppress the duplicate local-tools display notice at its source", () => {
  const warning = chatGptReadOnlyContextWarning({
    modelId: "gpt-5.6-sol",
    context: { messages: [] },
    stream: false,
    options: {},
    _harnessContext: {
      kind: "openclaw",
      taskId: "task-test",
      turnId: "turn-test",
      cwd: "/workspace",
    },
  }, {
    localToolsEnabled: false,
    solAvailable: true,
    extraHighAvailable: false,
    proAvailable: false,
  });
  expect(warning).toBeUndefined();
});
