import { afterEach, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { ProviderRegistry } from "../../src/providers/contracts";
import { RouterAuditLog } from "../../src/service/audit-log";
import { createTokenFreeApp } from "../../src/service/app";
import { FakeProvider } from "../helpers/fake-provider";

const temporaryDirectories: string[] = [];

function temporaryLogPath(): string {
  const directory = mkdtempSync(join(tmpdir(), "router-web-diagnostics-"));
  temporaryDirectories.push(directory);
  return join(directory, "router-web.jsonl");
}

afterEach(() => {
  while (temporaryDirectories.length) rmSync(temporaryDirectories.pop()!, { recursive: true, force: true });
});

test("audit log persists only the allowlisted request metadata and rotates", () => {
  const filePath = temporaryLogPath();
  const audit = new RouterAuditLog({ filePath, maxBytes: 1, now: () => new Date("2026-12-02T12:00:00.000Z") });
  audit.record({
    requestId: "request-a",
    requestedModel: "qwen-web",
    finalProvider: "qwen-web",
    fallbackChain: [],
    tools: [{ name: "exec", status: "returned" }],
    status: 200,
    latencyMs: 12,
    prompt: "PRIVATE-PROMPT",
    cookie: "PRIVATE-COOKIE",
  });
  audit.record({
    requestId: "request-b",
    requestedModel: "gemini-web",
    finalProvider: "gemini-web",
    fallbackChain: [],
    tools: [],
    status: 200,
    latencyMs: 5,
  });

  const serialized = `${readFileSync(filePath, "utf8")}${readFileSync(filePath.replace(/\.jsonl$/, ".1.jsonl"), "utf8")}`;
  expect(serialized).toContain('"requestId":"request-a"');
  expect(serialized).toContain('"timestamp":"2026-12-02T12:00:00.000Z"');
  expect(serialized).not.toContain("PRIVATE");
  expect(audit.recent()).toHaveLength(2);
});

test("diagnostic endpoints expose only provider and request metadata", async () => {
  const registry = new ProviderRegistry();
  registry.register(new FakeProvider("gemini-web", "web", "gemini-web", { available: true, recentLatencyMs: 7 }));
  const audit = new RouterAuditLog({ filePath: temporaryLogPath() });
  const app = createTokenFreeApp({
    registry,
    auditLog: audit,
    cdpInspector: async () => ({ pageUrls: ["https://gemini.google.com/app"], pageTargetCount: 1 }),
  });
  try {
    const providers = await app.fetch(new Request("http://127.0.0.1/health/providers"));
    expect(providers.status).toBe(200);
    const providerBody = await providers.json() as { providers: Array<{ providerId: string; cdpTabDetected: boolean; models: string[] }> };
    expect(providerBody.providers.find((entry) => entry.providerId === "gemini-web")).toMatchObject({
      cdpTabDetected: true,
      models: ["gemini-web"],
    });

    const completion = await app.fetch(new Request("http://127.0.0.1/v1/responses", {
      method: "POST",
      headers: { "content-type": "application/json", "x-request-id": "diagnostic-request" },
      body: JSON.stringify({ model: "gemini-web", input: "PRIVATE-PROMPT" }),
    }));
    expect(completion.status).toBe(200);

    const logs = await app.fetch(new Request("http://127.0.0.1/health/logs"));
    expect(logs.status).toBe(200);
    const logBody = await logs.json() as { events: Array<Record<string, unknown>> };
    expect(logBody.events).toHaveLength(1);
    expect(logBody.events[0]).toMatchObject({ requestId: "diagnostic-request", finalProvider: "gemini-web", status: 200 });
    expect(JSON.stringify(logBody)).not.toContain("PRIVATE");

    const probe = await app.fetch(new Request("http://127.0.0.1/health/providers/gemini-web/probe", { method: "POST" }));
    expect(probe.status).toBe(200);
    expect(probe.headers.get("x-request-id")).toBeTruthy();

    const ui = await app.fetch(new Request("http://127.0.0.1/ui"));
    expect(ui.status).toBe(200);
    expect(ui.headers.get("content-type")).toContain("text/html");
    expect(await ui.text()).not.toContain("PRIVATE");
    expect((await app.fetch(new Request("http://example.test/ui"))).status).toBe(404);
  } finally {
    app.close();
  }
});

test("ChatGPT Web probe uses its local bridge instead of requiring a CDP tab", async () => {
  const registry = new ProviderRegistry();
  registry.register(new FakeProvider("chatgpt-web", "web", "chatgpt-web", { available: true }));
  const app = createTokenFreeApp({
    registry,
    auditLog: new RouterAuditLog({ filePath: temporaryLogPath() }),
    cdpInspector: async () => ({ pageUrls: [], pageTargetCount: 0 }),
  });
  try {
    const response = await app.fetch(new Request("http://127.0.0.1/health/providers/chatgpt-web/probe", { method: "POST" }));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ providerId: "chatgpt-web", status: "ok" });
  } finally {
    app.close();
  }
});

test("Grok probe succeeds only when the exact dedicated host is present", async () => {
  const registry = new ProviderRegistry();
  registry.register(new FakeProvider("grok-web", "web", "grok-web", { available: true }));
  const app = createTokenFreeApp({
    registry,
    auditLog: new RouterAuditLog({ filePath: temporaryLogPath() }),
    cdpInspector: async () => ({ pageUrls: ["https://grok.com/"], pageTargetCount: 1 }),
  });
  try {
    const response = await app.fetch(new Request("http://127.0.0.1/health/providers/grok-web/probe", { method: "POST" }));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ providerId: "grok-web", status: "ok" });
  } finally {
    app.close();
  }
});
