import { expect, test } from "bun:test";
import {
  classifyGeminiBackendFailure,
  extractGeminiStreamGenerateText,
  GeminiWebAdapter,
  geminiToolSynthesisInput,
  geminiGenerationTransport,
  hasGeminiSubmissionEvidence,
} from "../../src/providers/web/gemini-web";

test("classifies Google's automated-query 503 as a rate limit", () => {
  const failure = classifyGeminiBackendFailure(
    503,
    "We're sorry, but your computer or network may be sending automated queries.",
  );

  expect(failure).toEqual({
    message: "Gemini Web temporarily blocked automated browser requests",
    rateLimited: true,
    transient: true,
    cooldownMs: 30 * 60_000,
  });
});

test("keeps an ordinary Gemini 503 as a short backend outage", () => {
  const failure = classifyGeminiBackendFailure(503, "Service unavailable");

  expect(failure).toEqual({
    message: "Gemini Web backend returned HTTP 503",
    rateLimited: false,
    transient: true,
    cooldownMs: 2 * 60_000,
  });
});

test("extracts the longest revised StreamGenerate snapshot", () => {
  const first = JSON.stringify([["wrb.fr", "x", JSON.stringify([null, null, null, null, [[null, ["Olá"]]]])]]);
  const complete = JSON.stringify([["wrb.fr", "x", JSON.stringify([null, null, null, null, [[null, ["Olá, Padre Flávio!"]]]])]]);
  const terminal = JSON.stringify([["wrb.fr", "x", JSON.stringify([null, null, null, null, [[null, ["OK"]]]])]]);
  expect(extractGeminiStreamGenerateText(`)]}'\n${first}\n${complete}\n${terminal}\n`)).toBe("Olá, Padre Flávio!");
});

test("ignores malformed and non-result StreamGenerate frames", () => {
  expect(extractGeminiStreamGenerateText("123\nnot-json\n[]\n")).toBe("");
});

test("requires a new turn or fresh response to acknowledge Gemini submission", () => {
  const baseline = { count: 0, text: "", streaming: false };
  expect(hasGeminiSubmissionEvidence(baseline, baseline, 0, 0)).toBe(false);
  expect(hasGeminiSubmissionEvidence(baseline, baseline, 0, 1)).toBe(true);
  expect(hasGeminiSubmissionEvidence(
    baseline,
    { count: 1, text: "Olá", identity: "response-1", streaming: false },
    0,
    0,
  )).toBe(true);
});

test("recognizes both current Gemini WebChannel and legacy StreamGenerate transports", () => {
  expect(geminiGenerationTransport(
    "https://geminiweb-pa.clients6.google.com/v1/processSession?VER=8&RID=rpc",
  )).toBe("webchannel");
  expect(geminiGenerationTransport(
    "https://gemini.google.com/_/BardChatUi/data/assistant.lamda.BardFrontendService/StreamGenerate",
  )).toBe("streamgenerate");
  expect(geminiGenerationTransport("https://gemini.google.com/_/BardChatUi/data/batchexecute")).toBeNull();
});

test("tool synthesis tells Gemini the host operation already completed", () => {
  const input = [{ role: "user", content: "Execute hostname neste computador." }];
  const synthesis = geminiToolSynthesisInput(
    input,
    JSON.stringify({ stdout: "PC-ATENDIMENTO", exit_code: 0, verification_tag: "RW-TEST" }),
    "Inclua o verification_tag na resposta.",
  );
  const text = synthesis[0]!.content;
  expect(text).toContain("Redija a resposta final");
  expect(text).toContain("resultado já obtido pelo aplicativo local");
  expect(text).toContain("PC-ATENDIMENTO");
  expect(text).toContain("RW-TEST");
  expect(text).not.toContain("Execute hostname");
});

test("exact full-transcript tool continuation returns the real result without reopening Gemini", async () => {
  let plannerCalls = 0;
  const adapter = new GeminiWebAdapter({
    cdpUrl: "http://127.0.0.1:1",
    plannerFetch: (async () => {
      plannerCalls += 1;
      throw new Error("planner should not run after a tool result");
    }) as typeof fetch,
  });
  const result = await adapter.run({
    input: [
      { role: "user", content: "Use a ferramenta local de execução para rodar exatamente: printf RW-GEMINI-TOOL-OK . Depois responda somente RW-GEMINI-TOOL-OK." },
      { type: "function_call", call_id: "call_1", name: "exec", arguments: '{"command":"printf RW-GEMINI-TOOL-OK"}' },
      { type: "function_call_output", call_id: "call_1", output: "RW-GEMINI-TOOL-OK" },
    ],
    tools: [{ type: "function", name: "exec" }],
    metadata: { continuation: true, requires_tools: true },
  }, {
    taskId: "stateless-openclaw-continuation",
    turnId: "turn-2",
    agentId: "teo",
    privacyClass: "normal",
  });
  expect(result.output).toEqual({ output_text: "RW-GEMINI-TOOL-OK" });
  expect(plannerCalls).toBe(0);
});
