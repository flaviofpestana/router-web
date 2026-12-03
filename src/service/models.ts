import { EXTRA_WEB_MODELS } from "../providers/web/extra-web-catalog";

type Effort = "low" | "medium" | "high";

type RouterWebModel = {
  id: string;
  effort: Effort;
  displayName: string;
  providerId?: string;
};

export const ROUTER_WEB_MODELS = [
  { id: "auto", effort: "medium", displayName: "Router Web — Auto" },
  { id: "auto-low", effort: "low", displayName: "Router Web — Auto Low" },
  { id: "auto-medium", effort: "medium", displayName: "Router Web — Auto Medium" },
  { id: "auto-high", effort: "high", displayName: "Router Web — Auto High" },
  { id: "chatgpt-web", effort: "medium", displayName: "ChatGPT Web — Auto", providerId: "chatgpt-web" },
  { id: "chatgpt-web-low", effort: "low", displayName: "ChatGPT Web — Low", providerId: "chatgpt-web" },
  { id: "chatgpt-web-medium", effort: "medium", displayName: "ChatGPT Web — Medium", providerId: "chatgpt-web" },
  { id: "chatgpt-web-high", effort: "high", displayName: "ChatGPT Web — High", providerId: "chatgpt-web" },
  { id: "claude-web", effort: "medium", displayName: "Claude Web — Auto", providerId: "claude-web" },
  { id: "gemini-web", effort: "medium", displayName: "Gemini Web — Auto", providerId: "gemini-web" },
  { id: "qwen-web", effort: "medium", displayName: "Qwen Web — Auto", providerId: "qwen-web" },
  { id: "deepseek-web", effort: "medium", displayName: "DeepSeek Web — Auto", providerId: "deepseek-web" },
  { id: "kimi-web", effort: "medium", displayName: "Kimi Web — Auto", providerId: "kimi-web" },
  { id: "zai-web", effort: "medium", displayName: "Z.ai Web — Auto", providerId: "zai-web" },
  { id: "mimo-web", effort: "medium", displayName: "Xiaomi MiMo Web — Auto", providerId: "mimo-web" },
  { id: "perplexity-web", effort: "medium", displayName: "Perplexity Web — Auto", providerId: "perplexity-web" },
  { id: "grok-web", effort: "medium", displayName: "Grok Web — Auto", providerId: "grok-web" },
  { id: "meta-web", effort: "medium", displayName: "Meta AI Web — Auto", providerId: "meta-web" },
  { id: "llama-cpp", effort: "medium", displayName: "llama.cpp — Local", providerId: "llama-cpp" },
  ...EXTRA_WEB_MODELS.map(({ id, name }) => ({ id, effort: "medium" as const, displayName: `${name} — Web`, providerId: id })),
] as const satisfies readonly RouterWebModel[];

const LEGACY_MODEL_ALIASES: Record<string, { effort: Effort; providerId?: string }> = {
  "router-web-0.1": { effort: "low" },
  "router-web-0.1-low": { effort: "low" },
  "router-web-0.1-medium": { effort: "medium" },
  "router-web-0.1-high": { effort: "high" },
};

export function isKnownModel(model: string): boolean {
  return ROUTER_WEB_MODELS.some((item) => item.id === model)
    || Object.hasOwn(LEGACY_MODEL_ALIASES, model);
}

/** OpenClaw occasionally forwards the configured alias verbatim, so wire
 * bodies can arrive as "router-web/chatgpt-web-medium" instead of the bare
 * route id. Accept both spellings at the boundary; unknown prefixed ids still
 * fail closed after canonicalization. */
export function canonicalRouterWebModel(model: string): string {
  return model.startsWith("router-web/") ? model.slice("router-web/".length) : model;
}

export function modelListResponse(registeredProviderIds: ReadonlySet<string>) {
  return {
    object: "list",
    // Registration is cheap and deterministic. Do not probe browser sessions
    // just to enumerate models, and never imply this is a live execution test.
    data: (ROUTER_WEB_MODELS as readonly RouterWebModel[])
      .filter((model) => model.providerId
        ? registeredProviderIds.has(model.providerId)
        : registeredProviderIds.size > 0)
      .map((model) => ({
      id: model.id,
      object: "model",
      created: 0,
      owned_by: "router-web",
      display_name: model.displayName,
    })),
  };
}

export function effortForModel(model?: string): "low" | "medium" | "high" {
  return ROUTER_WEB_MODELS.find((item) => item.id === model)?.effort
    ?? (model ? LEGACY_MODEL_ALIASES[model]?.effort : undefined)
    ?? "medium";
}

export function preferredProviderForModel(model?: string): string | undefined {
  const configured = ROUTER_WEB_MODELS.find((item) => item.id === model) as RouterWebModel | undefined;
  return configured?.providerId
    ?? (model ? LEGACY_MODEL_ALIASES[model]?.providerId : undefined);
}
