import { ProviderFailure, TokenFreeError } from "../../core/errors";
import type { ModelDescriptor, ProviderCapabilities, ProviderExecutionContext, ProviderHealth, ProviderRequest, ProviderResult } from "../../core/types";
import type { ProviderAdapter } from "../contracts";
import { reduceWebProviderStructuredInput } from "./tool-bridge";

export const CHATGPT_WEB_ROUTER_CONTEXT_WINDOW = 90_000;

export class ChatGptWebAdapter implements ProviderAdapter {
  readonly id: string;
  readonly family = "web" as const;

  constructor(private readonly options: { baseUrl: string; model: string; cwd: string; id?: string; fetch?: typeof fetch }) {
    this.id = options.id ?? "chatgpt-web";
  }

  async capabilities(): Promise<ProviderCapabilities> {
    return {
      text: true,
      vision: true,
      tools: true,
      streaming: false,
      contextWindow: CHATGPT_WEB_ROUTER_CONTEXT_WINDOW,
      sensitiveAllowed: true,
    };
  }

  async health(): Promise<ProviderHealth> {
    const requestFetch = this.options.fetch ?? fetch;
    const started = Date.now();
    try {
      const bridgeRoot = this.options.baseUrl.replace(/\/openclaw\/v1\/?$/, "");
      const response = await requestFetch(`${bridgeRoot}/healthz`, {
        method: "GET",
        signal: AbortSignal.timeout(2_500),
      });
      if (!response.ok) {
        return {
          available: false,
          recentLatencyMs: Date.now() - started,
        };
      }
      const body = await response.json() as Record<string, unknown>;
      return {
        available: body.status === "ok"
          && body.service === "codex-chatgpt-web"
          && body.accepting_turns === true,
        recentLatencyMs: Date.now() - started,
      };
    } catch {
      return {
        available: false,
        recentLatencyMs: Date.now() - started,
      };
    }
  }

  async listModels(): Promise<ModelDescriptor[]> {
    return [{ id: this.options.model, providerId: this.id, family: this.family }];
  }

  async run(request: ProviderRequest, context: ProviderExecutionContext): Promise<ProviderResult> {
    const requestFetch = this.options.fetch ?? fetch;
    const tools = compactOpenClawToolCatalog(request.tools);
    const instructions = chatbotXDiscoveryInstructions(request.instructions, request.tools);
    const input = reduceWebProviderStructuredInput(request.input);
    let response: Response;
    try {
      response = await requestFetch(`${this.options.baseUrl.replace(/\/$/, "")}/responses`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-token-free-cwd": this.options.cwd,
          "x-token-free-agent": context.agentId,
          "session_id": context.taskId,
        },
        body: JSON.stringify({
          model: request.metadata?.effort === "low" ? "router-web-0.1"
            : request.metadata?.effort === "high" ? "router-web-0.1-high"
            : request.metadata?.effort === "medium" ? "router-web-0.1-medium"
            : request.model ?? this.options.model,
          input,
          tools,
          instructions,
          tool_choice: request.toolChoice,
          parallel_tool_calls: request.parallelToolCalls,
          metadata: { ...(request.metadata ?? {}), token_free_task_id: context.taskId, token_free_turn_id: context.turnId },
        }),
      });
    } catch (error) {
      // Once fetch has started, a closed socket cannot tell us whether the Web
      // prompt was accepted. Replaying it may duplicate a command or trigger
      // anti-automation controls, so expose OpenClaw's terminal ambiguity code.
      throw new TokenFreeError(
        "PROVIDER_POST_DISPATCH_AMBIGUITY",
        "The ChatGPT Web bridge connection closed after dispatch; the request was not replayed",
        { cause: error instanceof Error ? error.message : String(error) },
      );
    }
    if (!response.ok) {
      const message = await response.text();
      throw new ProviderFailure(`ChatGPT Web bridge returned ${response.status}: ${message.slice(0, 300)}`, response.status === 429, response.status >= 500 || response.status === 429);
    }
    const output = await response.json();
    if (output && typeof output === "object" && (output as Record<string, unknown>).status === "failed") {
      const error = (output as Record<string, unknown>).error;
      const errorRecord = error && typeof error === "object" ? error as Record<string, unknown> : undefined;
      const message = typeof errorRecord?.message === "string" ? errorRecord.message : "ChatGPT Web bridge returned a failed response";
      const code = typeof errorRecord?.code === "string" ? errorRecord.code : undefined;
      const rateLimited = code === "rate_limit_exceeded";
      throw new ProviderFailure(`ChatGPT Web bridge failed: ${message}`, rateLimited, true, code ? { code } : undefined);
    }
    return {
      id: response.headers.get("x-response-id") ?? undefined,
      output: stripBridgeCommentaryPhases(output),
      // Router Web's standalone bridge is configured in browser-only mode.
      // Preserve that provenance so acceptance checks and callers can verify
      // that a pinned ChatGPT Web turn was actually synthesized in the Web UI.
      metadata: { response_source: "browser", browser_provider: this.id },
    };
  }
}

// Prompt hygiene: the bridge emits its "Local tools unavailable" notice as a
// phase:"commentary" assistant message and the real answer as
// phase:"final_answer". Commentary stays useful for debugging surfaces, but a
// user-facing reply must carry only the final answer whenever the bridge tags
// both phases. Untagged/legacy bridge output is passed through untouched.
export function stripBridgeCommentaryPhases(output: unknown): unknown {
  if (!output || typeof output !== "object" || !Array.isArray((output as Record<string, unknown>).output)) return output;
  const items = (output as Record<string, unknown>).output as unknown[];
  const finalMessages = items.filter((item) => {
    if (!item || typeof item !== "object") return false;
    const record = item as Record<string, unknown>;
    return record.type === "message" && record.role === "assistant" && record.phase === "final_answer";
  });
  if (!finalMessages.length) return output;
  const kept = items.filter((item) => {
    if (!item || typeof item !== "object") return true;
    const record = item as Record<string, unknown>;
    return !(record.type === "message" && record.role === "assistant" && record.phase === "commentary");
  });
  if (kept.length === items.length) return output;
  return { ...(output as Record<string, unknown>), output: kept };
}

export function compactOpenClawToolCatalog(tools: unknown[] | undefined): unknown[] | undefined {
  if (!tools) return undefined;
  return tools.filter((tool) => {
    if (!tool || typeof tool !== "object") return true;
    const name = (tool as Record<string, unknown>).name;
    if (typeof name !== "string" || !name.startsWith("chatbotx__")) return true;
    return name === "chatbotx__search_tools" || name === "chatbotx__call_tool";
  });
}

export function chatbotXDiscoveryInstructions(
  instructions: string | undefined,
  tools: unknown[] | undefined,
): string | undefined {
  const compacted = compactOpenClawToolCatalog(tools);
  if (!tools || !compacted || compacted.length === tools.length) return instructions;
  const hint = "Router Web exposes the full ChatbotX API through chatbotx__search_tools and chatbotx__call_tool. When a required ChatbotX capability is not listed directly, call chatbotx__search_tools first, then execute the returned exact tool name with chatbotx__call_tool.";
  return instructions ? `${instructions}\n\n${hint}` : hint;
}
