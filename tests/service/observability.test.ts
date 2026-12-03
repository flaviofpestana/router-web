import { expect, test } from "bun:test";
import { formatRouterRequestAudit, requestIdFor, toolExecutionSummary, withRequestId } from "../../src/service/observability";

test("request ids are propagated when valid and attached to the response", () => {
  const request = new Request("http://router-web/v1/responses", { headers: { "x-request-id": "telegram-req-42" } });
  const requestId = requestIdFor(request);
  expect(requestId).toBe("telegram-req-42");
  expect(withRequestId(new Response("ok"), requestId).headers.get("x-request-id")).toBe("telegram-req-42");
});

test("request audit contains only the allowlisted operational fields", () => {
  const line = formatRouterRequestAudit({
    requestId: "rw-test-1",
    requestedModel: "auto",
    finalProvider: "gemini-web",
    fallbackChain: ["claude-web"],
    tools: [{ name: "exec", status: "returned" }],
    status: 200,
    latencyMs: 12,
    prompt: "CONFIDENTIAL-PROMPT",
    authorization: "Bearer CONFIDENTIAL-TOKEN",
    response: "CONFIDENTIAL-RESPONSE",
  });
  expect(line).toContain('"requestId":"rw-test-1"');
  expect(line).toContain('"finalProvider":"gemini-web"');
  expect(line).toContain('"name":"exec"');
  expect(line).not.toContain("CONFIDENTIAL");
  expect(line).not.toContain("authorization");
  expect(line).not.toContain("prompt");
  expect(line).not.toContain("response");
});

test("tool audit keeps only names and lifecycle status", () => {
  const summary = toolExecutionSummary([
    { type: "function_call", call_id: "call_1", name: "exec", arguments: '{"command":"SECRET-COMMAND"}' },
    { type: "function_call_output", call_id: "call_1", output: "SECRET-OUTPUT" },
  ], {
    output: [{ type: "function_call", name: "write", arguments: '{"path":"SECRET-PATH"}' }],
  });
  expect(summary).toEqual([{ name: "exec", status: "returned" }, { name: "write", status: "requested" }]);
  expect(JSON.stringify(summary)).not.toContain("SECRET");
});
