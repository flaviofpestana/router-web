import { TokenFreeError } from "../core/errors";

export type AnthropicMessagesBody = {
  model?: unknown;
  system?: unknown;
  messages?: unknown;
  max_tokens?: unknown;
  tools?: unknown;
  tool_choice?: unknown;
  stream?: unknown;
};

function text(content: unknown): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content.map((part) => part && typeof part === "object" && typeof (part as Record<string, unknown>).text === "string"
    ? (part as Record<string, unknown>).text as string : "").join("");
}

function systemText(system: unknown): string {
  if (typeof system === "string") return system;
  if (!Array.isArray(system)) return "";
  return system.map((part) => text(part)).filter(Boolean).join("\n\n");
}

function userContent(content: unknown): Array<Record<string, unknown>> {
  if (typeof content === "string") return [{ type: "input_text", text: content }];
  if (!Array.isArray(content)) throw new TokenFreeError("AGENT_INVALID_REQUEST", "Anthropic user content must be text or content blocks");
  const converted: Array<Record<string, unknown>> = [];
  for (const part of content) {
    if (!part || typeof part !== "object") throw new TokenFreeError("AGENT_INVALID_REQUEST", "Anthropic content blocks must be objects");
    const record = part as Record<string, unknown>;
    if (record.type === "text" && typeof record.text === "string") converted.push({ type: "input_text", text: record.text });
    else if (record.type === "tool_result" && typeof record.tool_use_id === "string") {
      converted.push({ type: "function_call_output", call_id: record.tool_use_id, output: text(record.content) });
    } else throw new TokenFreeError("AGENT_INVALID_REQUEST", `Unsupported Anthropic user content block: ${String(record.type ?? "(missing)")}`);
  }
  return converted;
}

function assistantContent(content: unknown): Array<Record<string, unknown>> {
  if (!Array.isArray(content)) throw new TokenFreeError("AGENT_INVALID_REQUEST", "Anthropic assistant content must be content blocks");
  const converted: Array<Record<string, unknown>> = [];
  for (const part of content) {
    if (!part || typeof part !== "object") throw new TokenFreeError("AGENT_INVALID_REQUEST", "Anthropic content blocks must be objects");
    const record = part as Record<string, unknown>;
    if (record.type === "text" && typeof record.text === "string") converted.push({ type: "message", role: "assistant", content: [{ type: "output_text", text: record.text }] });
    else if (record.type === "tool_use" && typeof record.id === "string" && typeof record.name === "string") {
      converted.push({ type: "function_call", call_id: record.id, name: record.name, arguments: JSON.stringify(record.input ?? {}) });
    } else throw new TokenFreeError("AGENT_INVALID_REQUEST", `Unsupported Anthropic assistant content block: ${String(record.type ?? "(missing)")}`);
  }
  return converted;
}

export function responsesBodyFromAnthropicMessages(body: AnthropicMessagesBody): Record<string, unknown> {
  if (!Array.isArray(body.messages) || body.messages.length === 0) throw new TokenFreeError("AGENT_INVALID_REQUEST", "/v1/messages requires a non-empty messages array");
  const input: unknown[] = [];
  for (const message of body.messages) {
    if (!message || typeof message !== "object") throw new TokenFreeError("AGENT_INVALID_REQUEST", "Anthropic messages must be objects");
    const record = message as Record<string, unknown>;
    if (record.role === "user") input.push({ type: "message", role: "user", content: userContent(record.content) });
    else if (record.role === "assistant") input.push(...assistantContent(record.content));
    else throw new TokenFreeError("AGENT_INVALID_REQUEST", "Anthropic messages support only user and assistant roles");
  }
  if (!input.some((item) => (item as Record<string, unknown>).type === "message" || (item as Record<string, unknown>).type === "function_call_output")) {
    throw new TokenFreeError("AGENT_INVALID_REQUEST", "Anthropic messages require a user message or tool result");
  }
  const converted: Record<string, unknown> = { input, stream: false };
  if (typeof body.model === "string") converted.model = body.model;
  const instructions = systemText(body.system);
  if (instructions) converted.instructions = instructions;
  if (typeof body.max_tokens === "number") converted.max_output_tokens = body.max_tokens;
  if (Array.isArray(body.tools)) converted.tools = body.tools.map((tool) => {
    if (!tool || typeof tool !== "object") return tool;
    const record = tool as Record<string, unknown>;
    return typeof record.name === "string" ? {
      type: "function", name: record.name,
      ...(typeof record.description === "string" ? { description: record.description } : {}),
      parameters: record.input_schema ?? { type: "object" },
    } : record;
  });
  if (typeof body.tool_choice === "object" && body.tool_choice) {
    const choice = body.tool_choice as Record<string, unknown>;
    if (choice.type === "any") converted.tool_choice = "required";
    else if (choice.type === "tool" && typeof choice.name === "string") converted.tool_choice = { type: "function", name: choice.name };
    else if (choice.type === "auto") converted.tool_choice = "auto";
  }
  return converted;
}

function outputItems(json: Record<string, unknown>): Array<Record<string, unknown>> {
  return Array.isArray(json.output) ? json.output.filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === "object") : [];
}

function contentBlocks(json: Record<string, unknown>): Array<Record<string, unknown>> {
  const blocks: Array<Record<string, unknown>> = [];
  for (const item of outputItems(json)) {
    if (item.type === "function_call" && typeof item.name === "string") {
      let input: unknown = {};
      try { input = typeof item.arguments === "string" ? JSON.parse(item.arguments) : item.arguments ?? {}; } catch { input = {}; }
      blocks.push({ type: "tool_use", id: typeof item.call_id === "string" ? item.call_id : typeof item.id === "string" ? item.id : crypto.randomUUID(), name: item.name, input });
    }
    if (item.type === "message" && Array.isArray(item.content)) for (const part of item.content) {
      if (part && typeof part === "object" && typeof (part as Record<string, unknown>).text === "string") blocks.push({ type: "text", text: (part as Record<string, unknown>).text });
    }
  }
  return blocks;
}

function usage(json: Record<string, unknown>): Record<string, number> {
  const raw = json.usage && typeof json.usage === "object" ? json.usage as Record<string, unknown> : {};
  return { input_tokens: typeof raw.input_tokens === "number" ? raw.input_tokens : 0, output_tokens: typeof raw.output_tokens === "number" ? raw.output_tokens : 0 };
}

function anthropicError(status: number, json: Record<string, unknown>): Response {
  const raw = json.error && typeof json.error === "object" ? json.error as Record<string, unknown> : {};
  const type = status === 401 ? "authentication_error" : status === 429 ? "rate_limit_error" : status >= 500 ? "api_error" : "invalid_request_error";
  return Response.json({ type: "error", error: { type, message: typeof raw.message === "string" ? raw.message : "Request failed" } }, { status });
}

export async function anthropicMessagesResponseFromResponses(internal: Response, wantsStream: boolean): Promise<Response> {
  const json = await internal.json() as Record<string, unknown>;
  if (!internal.ok) return anthropicError(internal.status, json);
  const model = typeof json.model === "string" ? json.model : "auto";
  const blocks = contentBlocks(json);
  const stopReason = blocks.some((block) => block.type === "tool_use") ? "tool_use" : "end_turn";
  const message = { id: typeof json.id === "string" ? `msg_${json.id.replace(/[^a-zA-Z0-9_-]/g, "").slice(-48)}` : `msg_${crypto.randomUUID()}`, type: "message", role: "assistant", model, content: blocks, stop_reason: stopReason, stop_sequence: null, usage: usage(json) };
  if (!wantsStream) return Response.json(message);
  const encoder = new TextEncoder();
  const frame = (event: string, data: Record<string, unknown>) => encoder.encode(`event: ${event}\ndata: ${JSON.stringify({ type: event, ...data })}\n\n`);
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(frame("message_start", { message: { ...message, content: [], stop_reason: null } }));
      blocks.forEach((block, index) => {
        controller.enqueue(frame("content_block_start", { index, content_block: block.type === "text" ? { type: "text", text: "" } : { ...block, input: {} } }));
        if (block.type === "text") controller.enqueue(frame("content_block_delta", { index, delta: { type: "text_delta", text: block.text } }));
        else controller.enqueue(frame("content_block_delta", { index, delta: { type: "input_json_delta", partial_json: JSON.stringify(block.input ?? {}) } }));
        controller.enqueue(frame("content_block_stop", { index }));
      });
      controller.enqueue(frame("message_delta", { delta: { stop_reason: stopReason, stop_sequence: null }, usage: { output_tokens: message.usage.output_tokens } }));
      controller.enqueue(frame("message_stop", {}));
      controller.close();
    },
  });
  return new Response(stream, { headers: { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-cache" } });
}
