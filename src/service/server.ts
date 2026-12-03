import { ProviderRegistry } from "../providers/contracts";
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { ChatGptWebAdapter } from "../providers/web/chatgpt-web";
import { ClaudeWebAdapter } from "../providers/web/claude-web";
import { GeminiWebAdapter } from "../providers/web/gemini-web";
import { ConfigurableWebAdapter, ROUTER_WEB_SITES } from "../providers/web/configurable-web";
import { OpenAiCompatibleAdapter } from "../providers/api/openai-compatible";
import { OllamaAdapter } from "../providers/local/ollama";
import { createTokenFreeApp } from "./app";
import { validateListenSecurity } from "./listen-security";
import { RouterAuditLog } from "./audit-log";
import { inspectDedicatedCdpEndpoint } from "../providers/web/cdp-endpoint";

const env = (primary: string, legacy: string): string | undefined => process.env[primary] ?? process.env[legacy];
const toolPlannerModel = env("ROUTER_WEB_TOOL_PLANNER_MODEL", "TOKEN_FREE_TOOL_PLANNER_MODEL")
  ?? "qwen3.5:2b";

const registry = new ProviderRegistry();
const chatGptBridgeUrl = env("ROUTER_WEB_CHATGPT_WEB_URL", "TOKEN_FREE_CHATGPT_WEB_URL")
  ?? "http://127.0.0.1:17846/openclaw/v1";
const defaultOpenClawCwd = process.env.USERPROFILE
  ?? process.env.HOME
  ?? process.cwd();
registry.register(new ChatGptWebAdapter({
  baseUrl: chatGptBridgeUrl,
  model: env("ROUTER_WEB_CHATGPT_WEB_MODEL", "TOKEN_FREE_CHATGPT_WEB_MODEL") ?? "router-web-0.1-medium",
  cwd: env("ROUTER_WEB_OPENCLAW_CWD", "TOKEN_FREE_OPENCLAW_CWD") ?? defaultOpenClawCwd,
}));

const cdpUrl = env("ROUTER_WEB_CDP_URL", "TOKEN_FREE_CDP_URL");
if (cdpUrl) {
  registry.register(new ClaudeWebAdapter({
    cdpUrl,
    model: "claude-web",
    plannerBaseUrl: env("ROUTER_WEB_OLLAMA_URL", "TOKEN_FREE_OLLAMA_URL") ?? "http://127.0.0.1:11434",
    plannerModel: toolPlannerModel,
  }));
  registry.register(new GeminiWebAdapter({
    cdpUrl,
    model: "gemini-web",
    plannerBaseUrl: env("ROUTER_WEB_OLLAMA_URL", "TOKEN_FREE_OLLAMA_URL") ?? "http://127.0.0.1:11434",
    plannerModel: toolPlannerModel,
  }));
  for (const site of ROUTER_WEB_SITES) {
    registry.register(new ConfigurableWebAdapter(site, {
      cdpUrl,
      plannerBaseUrl: env("ROUTER_WEB_OLLAMA_URL", "TOKEN_FREE_OLLAMA_URL") ?? "http://127.0.0.1:11434",
      plannerModel: toolPlannerModel,
    }));
  }
}

const apiUrl = env("ROUTER_WEB_API_URL", "TOKEN_FREE_API_URL");
const llamaCppUrl = process.env.ROUTER_WEB_LLAMA_CPP_URL;
const llamaCppModel = process.env.ROUTER_WEB_LLAMA_CPP_MODEL;
if (llamaCppUrl && llamaCppModel) {
  registry.register(new OpenAiCompatibleAdapter({
    id: "llama-cpp",
    baseUrl: llamaCppUrl,
    model: llamaCppModel,
    protocol: "chat-completions",
    localTextContextWindow: 4096,
  }));
}
const apiModel = env("ROUTER_WEB_API_MODEL", "TOKEN_FREE_API_MODEL");
if (apiUrl && apiModel) {
  registry.register(new OpenAiCompatibleAdapter({
    baseUrl: apiUrl,
    model: apiModel,
    apiKey: env("ROUTER_WEB_API_KEY", "TOKEN_FREE_API_KEY"),
  }));
}

const openClawConfigPath = env("ROUTER_WEB_OPENCLAW_CONFIG", "TOKEN_FREE_OPENCLAW_CONFIG")
  ?? join(homedir(), ".openclaw", "openclaw.json");
if (existsSync(openClawConfigPath)) {
  try {
    const parsed = JSON.parse(readFileSync(openClawConfigPath, "utf8")) as Record<string, unknown>;
    const models = parsed.models && typeof parsed.models === "object" ? parsed.models as Record<string, unknown> : undefined;
    const providers = models?.providers && typeof models.providers === "object"
      ? models.providers as Record<string, unknown>
      : {};
    for (const [providerId, raw] of Object.entries(providers)) {
      if (!raw || typeof raw !== "object" || providerId === "router-web") continue;
      const provider = raw as Record<string, unknown>;
      if (provider.api !== "openai-completions") continue;
      if (typeof provider.baseUrl !== "string" || typeof provider.apiKey !== "string" || !provider.apiKey.trim()) continue;
      try {
        const host = new URL(provider.baseUrl).hostname.toLowerCase();
        if (host === "127.0.0.1" || host === "localhost" || host === "::1") continue;
      } catch {
        continue;
      }
      const configuredModels = Array.isArray(provider.models) ? provider.models : [];
      const modelIds = configuredModels.flatMap((item): string[] => {
        if (!item || typeof item !== "object") return [];
        const id = (item as Record<string, unknown>).id;
        return typeof id === "string" ? [id] : [];
      });
      if (!modelIds.length) continue;
      const selectedModel = modelIds.find((id) => /flash/i.test(id)) ?? modelIds[0]!;
      registry.register(new OpenAiCompatibleAdapter({
        id: providerId,
        baseUrl: provider.baseUrl,
        model: selectedModel,
        apiKey: provider.apiKey,
        protocol: "chat-completions",
      }));
    }
  } catch {
    // Keep Router Web available even if the external OpenClaw config is malformed.
  }
}

registry.register(new OllamaAdapter({
  baseUrl: env("ROUTER_WEB_OLLAMA_URL", "TOKEN_FREE_OLLAMA_URL") ?? "http://127.0.0.1:11434",
  model: env("ROUTER_WEB_OLLAMA_MODEL", "TOKEN_FREE_OLLAMA_MODEL") ?? "qwen3.5:4b",
}));

const listenHost = env("ROUTER_WEB_HOST", "TOKEN_FREE_HOST") ?? "127.0.0.1";
const apiToken = env("ROUTER_WEB_ACCESS_TOKEN", "TOKEN_FREE_ACCESS_TOKEN");
validateListenSecurity(listenHost, apiToken);

const app = createTokenFreeApp({
  dbPath: env("ROUTER_WEB_DB_PATH", "TOKEN_FREE_DB_PATH") ?? `${process.cwd()}/router-web.sqlite`,
  registry,
  apiToken,
  auditLog: new RouterAuditLog({ filePath: join(process.cwd(), "logs", "router-web.jsonl") }),
  ...(cdpUrl ? { cdpInspector: () => inspectDedicatedCdpEndpoint(cdpUrl) } : {}),
});

const server = Bun.serve({
  hostname: listenHost,
  port: Number(env("ROUTER_WEB_PORT", "TOKEN_FREE_PORT") ?? 17844),
  maxRequestBodySize: 16 * 1024 * 1024,
  // Deep provider probes hold the response open for tens of seconds while
  // adapters take turns behind the shared CDP lease. Without this, Bun's
  // default keep-alive idle timeout silently closes the in-flight client
  // socket (~10s) and the finished diagnostics reply is lost (empty reply).
  idleTimeout: 120,
  fetch: (request) => app.fetch(request),
});

console.log(`Router Web 0.1 listening on http://${server.hostname}:${server.port}`);
