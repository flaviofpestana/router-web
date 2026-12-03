import { createHash } from "node:crypto";
import type { CodexParsedRequest, TokenFreeHarnessContext } from "../types";
import type { ChatGptTurnEnvironment } from "../adapters/chatgpt-web/environment";

function record(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : undefined;
}

function portableAbsolutePath(value: string): boolean {
  return value.startsWith("/")
    || /^[A-Za-z]:[\\/]/.test(value)
    || /^\\\\[^\\]+\\[^\\]+/.test(value);
}

function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  const object = record(value);
  if (object) {
    return `{${Object.keys(object).sort().map(key => `${JSON.stringify(key)}:${canonicalJson(object[key])}`).join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

function isCurrentUserMessage(value: unknown): boolean {
  const item = record(value);
  return Boolean(item && item.role === "user");
}

function currentUserAnchor(input: unknown[]): number {
  for (let index = input.length - 1; index >= 0; index -= 1) {
    if (isCurrentUserMessage(input[index])) return index;
  }
  throw new Error("Token Free OpenClaw request requires a current user message");
}

function logicalTurnId(body: Record<string, unknown>): string {
  if (typeof body.input === "string") {
    if (body.input.length === 0) throw new Error("Token Free OpenClaw request requires a current user message");
    const digest = createHash("sha256").update(canonicalJson({ input: body.input })).digest("hex");
    return `openclaw-turn:${digest.slice(0, 32)}`;
  }

  const input = Array.isArray(body.input) ? body.input : Array.isArray(body.messages) ? body.messages : [];
  const anchor = currentUserAnchor(input);
  const stableInput = input.slice(0, anchor + 1);
  const digest = createHash("sha256").update(canonicalJson(stableInput)).digest("hex");
  return `openclaw-turn:${digest.slice(0, 32)}`;
}

function taskIdFor(headers: Headers, cwd: string, turnId: string): { taskId: string; agentName?: string } {
  const sessionId = headers.get("session_id")?.trim();
  const agentName = headers.get("x-token-free-agent")?.trim();
  if (sessionId) return { taskId: `openclaw:${sessionId}`, ...(agentName ? { agentName } : {}) };
  if (!agentName) {
    throw new Error("Token Free OpenClaw request requires session_id header or x-token-free-agent header");
  }
  // Some OpenClaw entry points (notably one-shot `agent exec`) omit session_id.  In that case
  // agent+cwd alone is too broad: unrelated requests from the same agent would share one retained
  // ChatGPT conversation and the Launcher could incorrectly reuse an old tab.  Bind the fallback
  // task identity to the logical user turn instead.  Tool-result continuation rounds keep the same
  // logical turn id, so they still retain the conversation they actually belong to.
  const digest = createHash("sha256").update(`${agentName}\0${cwd}\0${turnId}`).digest("hex").slice(0, 32);
  return { taskId: `openclaw:${agentName}:${digest}`, agentName };
}

export function openClawHarnessContext(rawBody: unknown, headers: Headers): TokenFreeHarnessContext {
  const body = record(rawBody);
  if (!body) throw new Error("Token Free OpenClaw request body must be a JSON object");

  const cwd = headers.get("x-token-free-cwd")?.trim();
  if (!cwd || !portableAbsolutePath(cwd)) {
    throw new Error("Token Free OpenClaw request requires an absolute x-token-free-cwd header");
  }
  const turnId = logicalTurnId(body);
  const identity = taskIdFor(headers, cwd, turnId);
  return {
    kind: "openclaw",
    taskId: identity.taskId,
    turnId,
    cwd,
    ...(identity.agentName ? { agentName: identity.agentName } : {}),
  };
}

/**
 * External-owner transport context only. This does not grant execution rights: the broker emits
 * tool requests back to OpenClaw, whose own runtime remains the executor and policy authority.
 */
export function openClawTurnEnvironment(parsed: CodexParsedRequest): ChatGptTurnEnvironment {
  const context = parsed._harnessContext;
  if (context?.kind !== "openclaw") throw new Error("OpenClaw harness context is unavailable");
  return {
    cwd: context.cwd,
    roots: [context.cwd],
    writableRoots: [context.cwd],
    sandboxPolicy: { type: "dangerFullAccess" },
    tools: parsed.context.tools ?? [],
  };
}
