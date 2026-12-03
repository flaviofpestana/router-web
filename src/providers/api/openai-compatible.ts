import { ProviderFailure, TokenFreeError } from "../../core/errors";
import type { ModelDescriptor, ProviderCapabilities, ProviderExecutionContext, ProviderHealth, ProviderRequest, ProviderResult } from "../../core/types";
import type { ProviderAdapter } from "../contracts";

type Protocol = "responses" | "chat-completions";

function textContent(value: unknown): string {
  if (typeof value === "string") return value;
  if (!Array.isArray(value)) return "";
  return value.flatMap((part): string[] => {
    if (typeof part === "string") return [part];
    if (!part || typeof part !== "object") return [];
    const record = part as Record<string, unknown>;
    if (typeof record.text === "string") return [record.text];
    return [];
  }).join("\n");
}

function toChatMessages(request: ProviderRequest): Array<Record<string, unknown>> {
  const messages: Array<Record<string, unknown>> = [];
  const seenCalls = new Set<string>();
  const pendingCalls = new Set<string>();
  let callMessage: { role: "assistant"; content: string | null; tool_calls: unknown[] } | undefined;
  let acceptingCalls = false;
  const requireCompletedCalls = () => {
    if (pendingCalls.size) throw new TokenFreeError("AGENT_INVALID_REQUEST", "Tool call history requires one result per call before continuing");
  };
  const appendMessage = (role: string, content: string) => {
    // Older histories put the assistant text after its calls.
    if (role === "assistant" && acceptingCalls && callMessage) {
      callMessage.content = [callMessage.content, content].filter(Boolean).join("\n");
      return;
    }
    requireCompletedCalls();
    messages.push({ role, content });
  };
  if (request.instructions?.trim()) messages.push({ role: "system", content: request.instructions.trim() });
  const input = Array.isArray(request.input) ? request.input : [request.input];
  for (const raw of input) {
    if (typeof raw === "string") {
      appendMessage("user", raw);
      continue;
    }
    if (!raw || typeof raw !== "object") continue;
    const item = raw as Record<string, unknown>;
    if (item.type === "function_call") {
      const { call_id: id, name } = item;
      if (typeof id !== "string" || !id.trim() || typeof name !== "string" || !name.trim() || seenCalls.has(id)) {
        throw new TokenFreeError("AGENT_INVALID_REQUEST", "Tool calls require a unique ID and a function name");
      }
      if (!acceptingCalls || !callMessage) {
        requireCompletedCalls();
        const previous = messages.at(-1);
        const content = previous?.role === "assistant" && typeof previous.content === "string" ? previous.content : null;
        if (content !== null) messages.pop();
        callMessage = { role: "assistant", content, tool_calls: [] };
        messages.push(callMessage);
        acceptingCalls = true;
      }
      seenCalls.add(id);
      pendingCalls.add(id);
      callMessage.tool_calls.push({
        id,
        type: "function",
        function: {
          name,
          arguments: typeof item.arguments === "string" ? item.arguments : JSON.stringify(item.arguments ?? {}),
        },
      });
      continue;
    }
    if (item.type === "function_call_output") {
      const id = item.call_id;
      if (typeof id !== "string" || !pendingCalls.delete(id)) {
        throw new TokenFreeError("AGENT_INVALID_REQUEST", "Tool output must match a pending call ID");
      }
      acceptingCalls = false;
      messages.push({
        role: "tool",
        tool_call_id: id,
        content: typeof item.output === "string" ? item.output : JSON.stringify(item.output ?? ""),
      });
      continue;
    }
    if ((item.type === "input_text" || item.type === "output_text") && typeof item.text === "string") {
      appendMessage(item.type === "output_text" ? "assistant" : "user", item.text);
      continue;
    }
    const role = typeof item.role === "string" ? item.role : "user";
    const content = textContent(item.content);
    if (content) appendMessage(role === "developer" ? "system" : role, content);
  }
  requireCompletedCalls();
  return messages;
}

function toChatTools(tools: unknown[] | undefined): unknown[] | undefined {
  if (!tools?.length) return;
  return tools.flatMap((raw): unknown[] => {
    if (!raw || typeof raw !== "object") return [];
    const tool = raw as Record<string, unknown>;
    if (tool.type !== "function") return [];
    if (tool.function && typeof tool.function === "object") return [tool];
    if (typeof tool.name !== "string") return [];
    return [{
      type: "function",
      function: {
        name: tool.name,
        ...(typeof tool.description === "string" ? { description: tool.description } : {}),
        parameters: tool.parameters && typeof tool.parameters === "object" ? tool.parameters : { type: "object", properties: {} },
      },
    }];
  });
}

function toChatToolChoice(choice: unknown): unknown {
  if (choice === undefined) return undefined;
  if (typeof choice === "string") return choice;
  if (!choice || typeof choice !== "object") return choice;
  const record = choice as Record<string, unknown>;
  if (record.type === "function" && typeof record.name === "string") {
    return { type: "function", function: { name: record.name } };
  }
  return choice;
}

export class OpenAiCompatibleAdapter implements ProviderAdapter {
  readonly id: string;
  readonly family: "api" | "local";

  constructor(private readonly options: {
    baseUrl: string;
    model: string;
    apiKey?: string;
    id?: string;
    protocol?: Protocol;
    localTextContextWindow?: number;
    fetch?: typeof fetch;
  }) {
    this.id = options.id ?? "openai-compatible";
    this.family = options.localTextContextWindow === undefined ? "api" : "local";
    if (this.family === "local") {
      const url = new URL(options.baseUrl);
      if (!["http:", "https:"].includes(url.protocol) ||
          !["127.0.0.1", "localhost", "[::1]"].includes(url.hostname) ||
          url.username || url.password) {
        throw new Error("Local model endpoint must use a loopback HTTP(S) URL without embedded credentials");
      }
    }
  }

  async capabilities(): Promise<ProviderCapabilities> {
    if (this.options.localTextContextWindow !== undefined) {
      return { text: true, vision: false, tools: false, streaming: false, contextWindow: this.options.localTextContextWindow, sensitiveAllowed: true };
    }
    return { text: true, vision: true, tools: true, streaming: false, contextWindow: 128000, sensitiveAllowed: true };
  }
  async health(): Promise<ProviderHealth> {
    if (this.family !== "local") return { available: true };
    try {
      const response = await (this.options.fetch ?? fetch)(`${this.options.baseUrl.replace(/\/$/, "")}/models`, {
        signal: AbortSignal.timeout(2000),
        redirect: "error",
      });
      if (!response.ok) return { available: false };
      const payload = await response.json() as { data?: Array<{ id?: string }> };
      return { available: Array.isArray(payload.data) && payload.data.some((model) => model?.id === this.options.model) };
    } catch {
      return { available: false };
    }
  }
  async listModels(): Promise<ModelDescriptor[]> { return [{ id: this.options.model, providerId: this.id, family: this.family }]; }

  async run(request: ProviderRequest, context: ProviderExecutionContext): Promise<ProviderResult> {
    const headers: Record<string, string> = { "content-type": "application/json" };
    if (this.options.apiKey) headers.authorization = `Bearer ${this.options.apiKey}`;
    const protocol = this.options.protocol ?? "responses";
    const endpoint = protocol === "chat-completions" ? "/chat/completions" : "/responses";
    const body = protocol === "chat-completions"
      ? {
        model: this.options.model,
        messages: toChatMessages(request),
        tools: toChatTools(request.tools),
        tool_choice: toChatToolChoice(request.toolChoice),
        parallel_tool_calls: request.parallelToolCalls,
        stream: false,
      }
      : {
        model: request.model ?? this.options.model,
        input: request.input,
        tools: request.tools,
        instructions: request.instructions,
        tool_choice: request.toolChoice,
        parallel_tool_calls: request.parallelToolCalls,
        metadata: { ...(request.metadata ?? {}), token_free_task_id: context.taskId, token_free_turn_id: context.turnId },
      };
    if (this.family === "local" && protocol === "chat-completions") {
      if (body.messages?.some((message) => message.role === "tool" || message.tool_calls)) {
        throw new ProviderFailure("Local text model cannot continue structured tool history", false, false);
      }
      delete body.tools;
      delete body.tool_choice;
      delete body.parallel_tool_calls;
    }
    const response = await (this.options.fetch ?? fetch)(`${this.options.baseUrl.replace(/\/$/, "")}${endpoint}`, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      ...(this.family === "local" ? { redirect: "error", signal: AbortSignal.timeout(120_000) } : {}),
    });
    if (!response.ok) {
      const message = this.family === "local" ? "Local inference failed" : await response.text();
      throw new ProviderFailure(`OpenAI-compatible provider returned ${response.status}: ${message.slice(0, 300)}`, response.status === 429, response.status >= 500 || response.status === 429);
    }
    const payload = await response.json() as Record<string, unknown>;
    if (protocol === "responses") return { output: payload };
    const choice = Array.isArray(payload.choices) ? payload.choices[0] as Record<string, unknown> | undefined : undefined;
    const message = choice?.message && typeof choice.message === "object" ? choice.message as Record<string, unknown> : undefined;
    if (message?.tool_calls != null && !Array.isArray(message.tool_calls)) {
      throw new ProviderFailure("OpenAI-compatible chat provider returned invalid tool calls");
    }
    const toolCalls = Array.isArray(message?.tool_calls) ? message.tool_calls : [];
    const content = typeof message?.content === "string" ? message.content : textContent(message?.content);
    if (toolCalls.length) {
      if (this.family === "local") throw new ProviderFailure("Local text model returned unexpected tool calls");
      const ids = new Set<string>();
      const calls = toolCalls.map((raw) => {
        const call = raw && typeof raw === "object" ? raw as Record<string, unknown> : undefined;
        const fn = call?.function && typeof call.function === "object" ? call.function as Record<string, unknown> : undefined;
        const id = call?.id;
        if (call?.type !== "function" || typeof id !== "string" || !id.trim() || ids.has(id) ||
            typeof fn?.name !== "string" || !fn.name.trim() || typeof fn.arguments !== "string") {
          throw new ProviderFailure("OpenAI-compatible chat provider returned a malformed or duplicate tool call");
        }
        ids.add(id);
        return { type: "function_call", call_id: id, name: fn.name, arguments: fn.arguments, status: "completed" };
      });
      return {
        output: {
          object: "response",
          status: "completed",
          output: [
            ...(content.trim() ? [{ type: "message", role: "assistant", content: [{ type: "output_text", text: content }] }] : []),
            ...calls,
          ],
        },
      };
    }
    if (!content.trim()) throw new ProviderFailure("OpenAI-compatible chat provider returned no usable text or tool call", false, true);
    return { output: { output_text: content } };
  }
}
