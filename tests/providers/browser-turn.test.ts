import { afterEach, expect, test } from "bun:test";
import { browserResponseTimeoutMs, browserToolContinuationTimeoutMs } from "../../src/providers/web/browser-turn";

const originalTimeout = process.env.ROUTER_WEB_BROWSER_RESPONSE_TIMEOUT_MS;
const originalContinuationTimeout = process.env.ROUTER_WEB_TOOL_CONTINUATION_TIMEOUT_MS;

afterEach(() => {
  if (originalTimeout === undefined) delete process.env.ROUTER_WEB_BROWSER_RESPONSE_TIMEOUT_MS;
  else process.env.ROUTER_WEB_BROWSER_RESPONSE_TIMEOUT_MS = originalTimeout;
  if (originalContinuationTimeout === undefined) delete process.env.ROUTER_WEB_TOOL_CONTINUATION_TIMEOUT_MS;
  else process.env.ROUTER_WEB_TOOL_CONTINUATION_TIMEOUT_MS = originalContinuationTimeout;
});

test("allows slow web providers five minutes by default", () => {
  delete process.env.ROUTER_WEB_BROWSER_RESPONSE_TIMEOUT_MS;
  expect(browserResponseTimeoutMs()).toBe(300_000);
});

test("keeps an explicit browser response timeout override", () => {
  process.env.ROUTER_WEB_BROWSER_RESPONSE_TIMEOUT_MS = "420000";
  expect(browserResponseTimeoutMs()).toBe(420_000);
});

test("gives tool-result synthesis its own bounded timeout", () => {
  delete process.env.ROUTER_WEB_TOOL_CONTINUATION_TIMEOUT_MS;
  expect(browserToolContinuationTimeoutMs()).toBe(600_000);
  process.env.ROUTER_WEB_TOOL_CONTINUATION_TIMEOUT_MS = "45000";
  expect(browserToolContinuationTimeoutMs()).toBe(60_000);
  process.env.ROUTER_WEB_TOOL_CONTINUATION_TIMEOUT_MS = "1500000";
  expect(browserToolContinuationTimeoutMs()).toBe(1_200_000);
});
