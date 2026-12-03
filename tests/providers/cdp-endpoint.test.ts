import { expect, test } from "bun:test";
import {
  inspectDedicatedCdpEndpoint,
  selectVerifiedProviderTarget,
} from "../../src/providers/web/cdp-endpoint";

function jsonResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    headers: { "content-type": "application/json" },
  });
}

test("confirms a dedicated CDP endpoint and selects only the exact provider host", async () => {
  const fetchImpl: typeof fetch = (async (url) => {
    if (String(url).endsWith("/json/version")) {
      return jsonResponse({ Browser: "Chrome/123", webSocketDebuggerUrl: "ws://127.0.0.1/devtools/browser/redacted" });
    }
    return jsonResponse([
      { id: "other", type: "page", url: "https://example.com" },
      { id: "provider", type: "page", url: "https://chat.qwen.ai/c/123" },
    ]);
  }) as typeof fetch;

  const inspection = await inspectDedicatedCdpEndpoint("http://127.0.0.1:9223", { fetchImpl });

  expect(inspection.pageTargetCount).toBe(2);
  expect(selectVerifiedProviderTarget(inspection.pageUrls, "chat.qwen.ai")).toBe("https://chat.qwen.ai/c/123");
  expect(selectVerifiedProviderTarget(inspection.pageUrls, "qwen.ai")).toBeNull();
});

test("fails closed with a sanitized error when the dedicated CDP version endpoint is unavailable", async () => {
  const fetchImpl: typeof fetch = (async () => {
    throw new Error("connection refused with secret=must-not-leak");
  }) as typeof fetch;

  await expect(inspectDedicatedCdpEndpoint("http://127.0.0.1:9223", { fetchImpl })).rejects.toThrow(
    "Dedicated Chrome CDP endpoint is unavailable; refusing to attach to an unverified browser",
  );
  await expect(inspectDedicatedCdpEndpoint("http://127.0.0.1:9223", { fetchImpl })).rejects.not.toThrow(
    "must-not-leak",
  );
});

test("fails closed when the CDP target list is ambiguous or malformed", async () => {
  const fetchImpl: typeof fetch = (async (url) => {
    if (String(url).endsWith("/json/version")) {
      return jsonResponse({ Browser: "Chrome/123", webSocketDebuggerUrl: "ws://127.0.0.1/devtools/browser/redacted" });
    }
    return jsonResponse({ not: "an array" });
  }) as typeof fetch;

  await expect(inspectDedicatedCdpEndpoint("http://127.0.0.1:9223", { fetchImpl })).rejects.toThrow(
    "Dedicated Chrome CDP target list is invalid; refusing to attach to an ambiguous browser",
  );
});
