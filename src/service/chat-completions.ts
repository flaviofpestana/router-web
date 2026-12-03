import { TokenFreeError } from "../core/errors";

// B07: OpenAI Chat Completions compatibility surface for the internal
// Responses pipeline. Pure converter: it widens the wire protocol, never the
// routing/identity/skills semantics. Every converted request re-enters
// /v1/responses through the same handler so auth, fail-closed validation,
// provider routing and local shortcuts behave identically.

export type ChatCompletionsBody = {
  model?: unknown;
  messages?: unknown;
  tools?: unknown;
  tool_choice?: unknown;
  parallel_tool_calls?: unknown;
  instructions?: unknown;
  stream?: unknown;
  max_tokens?: unknown;
  max_completion_tokens?: unknown;
};

function textFromContent(content: unknown): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content.map((part) => {
    if (typeof part === "string") return part;
    if (!part || typeof part !== "object") return "";
    const record = part as Record<string, unknown>;
    if (typeof record.text === "string") return record.text;
    return "";
  }).join("");
}

function userContentFromChat(content: unknown): Array<Record<string, unknown>> {
  if (typeof content === "string") return [{ type: "input_text", text: content }];
  if (content === null || content === undefined) return [];
  if (!Array.isArray(content)) {
    throw new TokenFreeError("AGENT_INVALID_REQUEST", "chat.completions message content must be a string or content-part array");
  }
  return content.map((part) => {
    if (typeof part === "string") return { type: "input_text", text: part };
    if (!part || typeof part !== "object") {
      throw new TokenFreeError("AGENT_INVALID_REQUEST", "chat.completions content parts must be objects");
    }
    const record = part as Record<string, unknown>;
    if ((record.type === "text" || record.type === "input_text") && typeof record.text === "string") {
      return { type: "input_text", text: record.text };
    }
    if (record.type === "image_url") {
      const image = record.image_url;
      const imageRecord = image && typeof image === "object" ? image as Record<string, unknown> : undefined;
      const imageUrl = typeof image === "string" ? image : typeof imageRecord?.url === "string" ? imageRecord.url : undefined;
      if (!imageUrl) throw new TokenFreeError("AGENT_INVALID_REQUEST", "chat.completions image_url content requires a URL");
      return {
        type: "input_image",
        image_url: imageUrl,
        ...(typeof imageRecord?.detail === "string" ? { detail: imageRecord.detail } : {}),
      };
    }
    throw new TokenFreeError("AGENT_INVALID_REQUEST", `Unsupported chat.completions content part: ${String(record.type ?? "(missing)")}`);
  });
}

export function responsesBodyFromChatCompletions(body: ChatCompletionsBody): Record<string, unknown> {
  if (!Array.isArray(body.messages) || body.messages.length === 0) {
    throw new TokenFreeError("AGENT_INVALID_REQUEST", "/v1/chat/completions requires a non-empty messages array");
  }
  const systemChunks: string[] = [];
  if (typeof body.instructions === "string" && body.instructions.trim()) systemChunks.push(body.instructions);
  const input: unknown[] = [];
  for (const message of body.messages) {
    if (!message || typeof message !== "object") {
      throw new TokenFreeError("AGENT_INVALID_REQUEST", "chat.completions messages must be objects");
    }
    const record = message as Record<string, unknown>;
    const role = typeof record.role === "string" ? record.role.toLowerCase() : "";
    const text = textFromContent(record.content);
    if (role === "system" || role === "developer") {
      if (text.trim()) systemChunks.push(text);
      continue;
    }
    if (role === "user") {
      input.push({ type: "message", role: "user", content: userContentFromChat(record.content) });
      continue;
    }
    if (role === "assistant") {
      if (text.length) input.push({ type: "message", role: "assistant", content: [{ type: "output_text", text }] });
      if (Array.isArray(record.tool_calls) && record.tool_calls.length) {
        for (const call of record.tool_calls) {
          const callRecord = (call && typeof call === "object" ? call : {}) as Record<string, unknown>;
          const fn = (callRecord.function && typeof callRecord.function === "object" ? callRecord.function : {}) as Record<string, unknown>;
          if (typeof callRecord.id !== "string" || !callRecord.id.trim() || typeof fn.name !== "string" || !fn.name.trim()) {
            throw new TokenFreeError("AGENT_INVALID_REQUEST", "chat.completions tool calls require an ID and function name");
          }
          input.push({
            type: "function_call",
            call_id: callRecord.id,
            name: fn.name,
            arguments: typeof fn.arguments === "string" ? fn.arguments : JSON.stringify(fn.arguments ?? fn.args ?? {}),
          });
        }
      }
      continue;
    }
    if (role === "tool") {
      if (typeof record.tool_call_id !== "string" || !record.tool_call_id.trim()) {
        throw new TokenFreeError("AGENT_INVALID_REQUEST", "chat.completions tool results require a tool_call_id");
      }
      input.push({
        type: "function_call_output",
        call_id: record.tool_call_id,
        output: text,
      });
      continue;
    }
    throw new TokenFreeError("AGENT_INVALID_REQUEST", `Unsupported chat.completions message role: ${role || "(missing)"}`);
  }
  const hasHumanTurn = input.some((item) => {
    const record = item as Record<string, unknown>;
    return record.type === "message" && record.role === "user";
  });
  const hasToolOutput = input.some((item) => (item as Record<string, unknown>).type === "function_call_output");
  if (!hasHumanTurn && !hasToolOutput) {
    throw new TokenFreeError("AGENT_INVALID_REQUEST", "chat.completions requests need at least one user message or tool output");
  }
  const converted: Record<string, unknown> = { input, stream: false };
  if (typeof body.model === "string") converted.model = body.model;
  if (systemChunks.length) converted.instructions = systemChunks.join("\n\n");
  if (Array.isArray(body.tools)) {
    converted.tools = body.tools.map((tool) => {
      if (!tool || typeof tool !== "object") return tool;
      const record = tool as Record<string, unknown>;
      const fn = (record.function && typeof record.function === "object" ? record.function : undefined) as Record<string, unknown> | undefined;
      if (record.type === "function" && fn) {
        return {
          type: "function",
          name: fn.name,
          ...(typeof fn.description === "string" ? { description: fn.description } : {}),
          parameters: fn.parameters ?? { type: "object" },
        };
      }
      return record;
    });
  }
  if (typeof body.tool_choice === "string" || typeof body.tool_choice === "boolean") {
    converted.tool_choice = body.tool_choice;
  } else if (body.tool_choice && typeof body.tool_choice === "object") {
    const record = body.tool_choice as Record<string, unknown>;
    const fn = (record.function && typeof record.function === "object" ? record.function : undefined) as Record<string, unknown> | undefined;
    converted.tool_choice = typeof record.name === "string" && record.type === "function"
      ? record
      : fn && typeof fn.name === "string"
        ? { type: "function", name: fn.name }
        : record;
  }
  if (typeof body.parallel_tool_calls === "boolean") converted.parallel_tool_calls = body.parallel_tool_calls;
  const maxOutputTokens = typeof body.max_completion_tokens === "number" ? body.max_completion_tokens : body.max_tokens;
  if (typeof maxOutputTokens === "number") converted.max_output_tokens = maxOutputTokens;
  return converted;
}

function responsesOutputText(json: Record<string, unknown>): string {
  const output = Array.isArray(json.output) ? json.output : [];
  return output.flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const content = (item as Record<string, unknown>).content;
    if (!Array.isArray(content)) return [];
    return content.map((part) => {
      if (!part || typeof part !== "object") return "";
      const record = part as Record<string, unknown>;
      return typeof record.text === "string" ? record.text : "";
    }).filter(Boolean);
  }).join("\n");
}

function errorTypeForStatus(status: number): string {
  if (status === 401) return "authentication_error";
  if (status === 403) return "permission_error";
  if (status === 413) return "request_too_large";
  if (status === 429) return "rate_limit_error";
  if (status >= 500) return "server_error";
  return "invalid_request_error";
}

function responsesToolCalls(json: Record<string, unknown>): Array<Record<string, unknown>> {
  const output = Array.isArray(json.output) ? json.output : [];
  return output.flatMap((item, index) => {
    if (!item || typeof item !== "object") return [];
    const record = item as Record<string, unknown>;
    if (record.type !== "function_call" || typeof record.name !== "string") return [];
    return [{
      id: typeof record.call_id === "string" ? record.call_id : typeof record.id === "string" ? record.id : `call_${index}`,
      type: "function",
      function: {
        name: record.name,
        arguments: typeof record.arguments === "string" ? record.arguments : JSON.stringify(record.arguments ?? {}),
      },
    }];
  });
}

function chatUsage(json: Record<string, unknown>): Record<string, number> {
  const usage = json.usage && typeof json.usage === "object" ? json.usage as Record<string, unknown> : {};
  const prompt = typeof usage.input_tokens === "number" ? usage.input_tokens
    : typeof usage.prompt_tokens === "number" ? usage.prompt_tokens : 0;
  const completion = typeof usage.output_tokens === "number" ? usage.output_tokens
    : typeof usage.completion_tokens === "number" ? usage.completion_tokens : 0;
  return {
    prompt_tokens: prompt,
    completion_tokens: completion,
    total_tokens: typeof usage.total_tokens === "number" ? usage.total_tokens : prompt + completion,
  };
}

export function chatCompletionsResponseFromResponses(
  internalResponse: Response,
  wantsStream: boolean,
): Promise<Response> {
  return internalResponse.json().then((unknownJson) => {
    const json = (unknownJson && typeof unknownJson === "object" ? unknownJson : {}) as Record<string, unknown>;
    const status = internalResponse.status;
    if (!internalResponse.ok) {
      const rawError = (json.error && typeof json.error === "object" ? json.error : {}) as Record<string, unknown>;
      return Response.json({
        error: {
          message: typeof rawError.message === "string" ? rawError.message : "Request failed",
          type: errorTypeForStatus(status),
          param: null,
          code: typeof rawError.code === "string" ? rawError.code : "AGENT_INTERNAL",
          ...(rawError.details !== undefined ? { details: rawError.details } : {}),
        },
      }, { status });
    }
    const text = responsesOutputText(json);
    const created = typeof json.created_at === "number" ? json.created_at : Math.floor(Date.now() / 1000);
    const rawId = typeof json.id === "string" ? json.id : `chatcmpl-${crypto.randomUUID()}`;
    const id = rawId.startsWith("rw_") ? `chatcmpl-${rawId.slice(3)}` : rawId;
    const model = typeof json.model === "string" ? json.model : "auto";
    const toolCalls = responsesToolCalls(json);
    const finishReason = toolCalls.length ? "tool_calls" as const : "stop" as const;
    const completion = {
      id,
      object: "chat.completion",
      created,
      model,
      choices: [{
        index: 0,
        message: { role: "assistant", content: text || null, ...(toolCalls.length ? { tool_calls: toolCalls } : {}) },
        finish_reason: finishReason,
      }],
      usage: chatUsage(json),
      ...(json.router_web !== undefined ? { router_web: json.router_web } : {}),
    };
    if (!wantsStream) return Response.json(completion);
    const encoder = new TextEncoder();
    const base = { id, object: "chat.completion.chunk", created, model };
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        const frame = (payload: Record<string, unknown>) => encoder.encode(`data: ${JSON.stringify(payload)}\n\n`);
        controller.enqueue(frame({ ...base, choices: [{ index: 0, delta: { role: "assistant", content: "" }, finish_reason: null }] }));
        if (text.length) {
          controller.enqueue(frame({ ...base, choices: [{ index: 0, delta: { content: text }, finish_reason: null }] }));
        }
        for (const [index, toolCall] of toolCalls.entries()) {
          controller.enqueue(frame({ ...base, choices: [{ index: 0, delta: { tool_calls: [{ index, ...toolCall }] }, finish_reason: null }] }));
        }
        controller.enqueue(frame({ ...base, choices: [{ index: 0, delta: {}, finish_reason: finishReason }] }));
        controller.enqueue(encoder.encode("data: [DONE]\n\n"));
        controller.close();
      },
    });
    return new Response(stream, { headers: { "content-type": "text/event-stream", "cache-control": "no-cache" } });
  });
}
