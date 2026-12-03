import { expect, test } from "bun:test";
import { normalizeOpenClawRequest } from "../../src/agents/openclaw/responses-compat";

test("accepts a top-level input_text human turn and skips internal input_text carriers", () => {
  const human = { type: "input_text", text: "Execute hostname" };
  const result = normalizeOpenClawRequest({ input: [human,
    { type: "input_text", text: "<<<BEGIN_OPENCLAW_INTERNAL_CONTEXT>>>runtime<<<END_OPENCLAW_INTERNAL_CONTEXT>>>" },
  ] });
  expect(result.currentUserMessage).toBe(human);
});

test("accepts modern user message", () => {
  const normalized = normalizeOpenClawRequest({ input: [{ role: "user", content: "oi" }] });
  expect(normalized.isContinuation).toBe(false);
  expect(normalized.currentUserMessage).toBeDefined();
});

test("accepts legacy continuation without a fresh user message", () => {
  const normalized = normalizeOpenClawRequest({
    previous_response_id: "resp_123",
    input: [{ type: "function_call_output", call_id: "call_1", output: "done" }],
  });
  expect(normalized.isContinuation).toBe(true);
  expect(normalized.previousResponseId).toBe("resp_123");
  expect(normalized.functionCallOutputs).toHaveLength(1);
});

test("accepts a full-transcript tool continuation without previous_response_id", () => {
  const normalized = normalizeOpenClawRequest({
    input: [
      { type: "message", role: "user", content: [{ type: "input_text", text: "Execute hostname e responda somente com o resultado." }] },
      { type: "function_call", call_id: "call_1", name: "exec", arguments: '{"command":"hostname"}' },
      { type: "function_call_output", call_id: "call_1", output: "PC-ATENDIMENTO" },
    ],
  });
  expect(normalized.previousResponseId).toBeUndefined();
  expect(normalized.isContinuation).toBe(true);
  expect(normalized.functionCallOutputs).toHaveLength(1);
});

test("selects the latest human user turn even with trailing internal context", () => {
  const latest = { role: "user", content: [{ type: "input_text", text: "prossiga" }] };
  const normalized = normalizeOpenClawRequest({ input: [
    { role: "user", content: "execute uname" },
    { role: "assistant", content: "pending" },
    latest,
    { role: "user", content: "<<<BEGIN_OPENCLAW_INTERNAL_CONTEXT>>>\ninternal\n<<<END_OPENCLAW_INTERNAL_CONTEXT>>>" },
  ] });
  expect(normalized.currentUserMessage).toEqual(latest);
});

test("selects the latest human turn before the modern OpenClaw runtime-context carrier", () => {
  const latest = { role: "user", content: "Téo, quais Skills estão disponíveis para seu uso?" };
  const runtimeContext = {
    role: "user",
    content: [
      "OpenClaw runtime context:",
      "Conversation info: ⟦openclaw:ctx⟧",
      '{"chat_id":"telegram:-5436558523","message_id":"2258"}',
      "Available skills: browser-use, local-ollama-handoff, obsidian-memory",
      "End OpenClaw runtime context.",
    ].join("\n"),
  };
  const normalized = normalizeOpenClawRequest({ input: [
    { role: "user", content: "Oi, qual seu nome?" },
    { role: "assistant", content: "Meu nome é Téo Maria de Jesus 🌌." },
    latest,
    runtimeContext,
  ] });
  expect(normalized.currentUserMessage).toEqual(latest);
});

test("old tool outputs do not turn a new human message into a continuation", () => {
  const latest = { role: "user", content: "Téo, quais Skills estão disponíveis para seu uso?" };
  const normalized = normalizeOpenClawRequest({
    previous_response_id: "resp_previous",
    input: [
      { role: "user", content: "Execute hostname" },
      { type: "function_call", call_id: "call_old", name: "exec", arguments: "{}" },
      { type: "function_call_output", call_id: "call_old", output: "PC-ATENDIMENTO" },
      { role: "assistant", content: "O hostname é PC-ATENDIMENTO." },
      latest,
      { role: "user", content: "<<<BEGIN_OPENCLAW_INTERNAL_CONTEXT>>>runtime<<<END_OPENCLAW_INTERNAL_CONTEXT>>>" },
    ],
  });
  expect(normalized.currentUserMessage).toEqual(latest);
  expect(normalized.isContinuation).toBe(false);
  expect(normalized.functionCallOutputs).toHaveLength(0);
});

test("accepts a single OpenClaw auxiliary developer message", () => {
  const normalized = normalizeOpenClawRequest({
    input: [{ type: "message", role: "developer", content: [{ type: "input_text", text: "Summarize the session state." }] }],
  });
  expect(normalized.isContinuation).toBe(false);
  expect(normalized.currentUserMessage).toBeUndefined();
});

test("does not accept arbitrary assistant-only history as an auxiliary request", () => {
  expect(() => normalizeOpenClawRequest({ input: [
    { type: "message", role: "assistant", content: "old answer" },
    { type: "message", role: "assistant", content: "another old answer" },
  ] })).toThrow("OpenClaw request needs a user message or a valid continuation");
});
