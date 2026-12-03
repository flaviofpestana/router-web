import { createHash } from "node:crypto";
import Ajv from "ajv";
import { namespacedToolName, type AdapterEvent, type CodexTool, type CodexToolChoice } from "../types";

const ajv = new Ajv({ strict: false, allErrors: true, validateFormats: false });

export const TOKEN_FREE_TOOL_CALL_KEY = "token_free_tool_call";

export interface TokenFreeDetachedToolCall {
  id: string;
  wireName: string;
  freeform: boolean;
  arguments?: Record<string, unknown>;
  input?: string;
}

function record(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : undefined;
}

export function tokenFreeDetachedToolCatalog(tools: readonly CodexTool[]): Record<string, unknown>[] {
  return tools.map(tool => ({
    wire_name: namespacedToolName(tool.namespace, tool.name),
    description: tool.description,
    freeform: tool.freeform === true,
    ...(tool.freeform ? {} : { parameters: tool.parameters }),
  }));
}

export function parseTokenFreeDetachedToolCall(
  text: string,
  tools: readonly CodexTool[],
  roundIdentity = "",
): TokenFreeDetachedToolCall | undefined {
  // The browser Markdown exporter renders a code-block language label as a separate
  // "JSON" paragraph. Accept that exact wrapper, never arbitrary surrounding prose.
  const fenced = text.trim().match(/^(?:JSON\s*\n\s*)?```(?:json)?\s*\n([\s\S]*?)\n```$/i);
  const trimmed = (fenced?.[1] ?? text).trim();
  if (!trimmed.startsWith("{") || !trimmed.endsWith("}")) return undefined;
  // ChatGPT's Markdown renderer may escape underscores in otherwise raw JSON text. This is not a
  // valid JSON escape, so normalize only that renderer artifact before decoding; ordinary JSON
  // backslashes (including Windows paths) remain untouched.
  let normalized = trimmed;
  let decoded: unknown;
  try { decoded = JSON.parse(normalized); } catch {
    // Remove only an odd, unpaired Markdown escape. Valid JSON (including paths
    // containing backslash + underscore) is decoded unchanged above.
    normalized = trimmed.replace(/(\\+)_/g, (match, slashes: string) =>
      slashes.length % 2 === 1 ? slashes.slice(1) + "_" : match);
    try { decoded = JSON.parse(normalized); } catch { return undefined; }
  }
  const outer = record(decoded);
  if (!outer || Object.keys(outer).length !== 1 || !(TOKEN_FREE_TOOL_CALL_KEY in outer)) return undefined;
  const payload = record(outer[TOKEN_FREE_TOOL_CALL_KEY]);
  if (!payload || typeof payload.wire_name !== "string" || !payload.wire_name) {
    throw new Error("Token Free tool envelope requires token_free_tool_call.wire_name");
  }
  const tool = tools.find(candidate => namespacedToolName(candidate.namespace, candidate.name) === payload.wire_name);
  if (!tool) throw new Error(`Token Free model requested an unavailable OpenClaw tool: ${payload.wire_name}`);
  const digest = createHash("sha256").update(JSON.stringify([roundIdentity, decoded])).digest("hex").slice(0, 24);
  if (tool.freeform) {
    if (typeof payload.input !== "string" || payload.arguments !== undefined) {
      throw new Error(`Token Free freeform tool ${payload.wire_name} requires input and no arguments`);
    }
    return { id: `call_token_free_${digest}`, wireName: payload.wire_name, freeform: true, input: payload.input };
  }
  const args = payload.arguments === undefined ? {} : record(payload.arguments);
  if (!args || payload.input !== undefined) {
    throw new Error(`Token Free structured tool ${payload.wire_name} requires object arguments and no input`);
  }
  if (!ajv.validate(tool.parameters, args)) {
    throw new Error(`Token Free tool ${payload.wire_name} arguments do not match its schema: ${ajv.errorsText()}`);
  }
  return { id: `call_token_free_${digest}`, wireName: payload.wire_name, freeform: false, arguments: args };
}

export function rewriteTokenFreeDetachedEvents(
  events: readonly AdapterEvent[],
  tools: readonly CodexTool[],
  roundIdentity = "",
  toolChoice?: CodexToolChoice,
): AdapterEvent[] {
  const terminal = events.at(-1);
  if (terminal?.type !== "done" || terminal.endTurn === false
    || events.some(event => event.type === "error" || event.type === "incomplete" || event.type === "tool_call_start")) {
    return [...events];
  }
  const finalText = events
    .filter((event): event is Extract<AdapterEvent, { type: "text_delta" }> => event.type === "text_delta")
    .filter(event => event.phase === undefined || event.phase === "final_answer")
    .map(event => event.text)
    .join("");
  const call = parseTokenFreeDetachedToolCall(finalText, tools, roundIdentity);
  const required = toolChoice === "required" || (typeof toolChoice === "object"
    && ("name" in toolChoice || toolChoice.mode === "required"));
  if (!call) {
    if (required) throw new Error("Token Free response did not contain the required tool call");
    return [...events];
  }
  if (toolChoice === "none" || (typeof toolChoice === "object"
    && ("name" in toolChoice ? toolChoice.name !== call.wireName : !toolChoice.allowedTools.includes(call.wireName)))) {
    throw new Error("Token Free tool call is disallowed by tool_choice");
  }
  const preserved = events.filter(event => event.type !== "text_delta" && event.type !== "done");
  return [
    ...preserved,
    { type: "tool_call_start", id: call.id, name: call.wireName },
    {
      type: "tool_call_delta",
      arguments: JSON.stringify(call.freeform ? { input: call.input ?? "" } : call.arguments ?? {}),
    },
    { type: "tool_call_end" },
    {
      type: "done",
      ...(terminal?.usage ? { usage: terminal.usage } : {}),
      stopReason: "tool_use",
      endTurn: false,
    },
  ];
}
