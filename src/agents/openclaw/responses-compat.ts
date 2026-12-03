import { TokenFreeError } from "../../core/errors";
import { canonicalRouterWebModel } from "../../service/models";
import { webHumanTurnText } from "../../providers/web/tool-bridge";

export type NormalizedOpenClawRequest = {
  model?: string;
  previousResponseId?: string;
  isContinuation: boolean;
  currentUserMessage?: unknown;
  functionCallOutputs: unknown[];
  rawInput: unknown;
};

export function normalizeOpenClawRequest(body: Record<string, unknown>): NormalizedOpenClawRequest {
  const input = body.input;
  const items = Array.isArray(input) ? input : input === undefined ? [] : [input];
  // OpenClaw may send the entire transcript followed by an internal context
  // carrier encoded as a user message. Select the latest *human* turn.
  let latestHumanIndex = -1;
  for (let index = 0; index < items.length; index += 1) {
    if (webHumanTurnText(items[index]) !== undefined) latestHumanIndex = index;
  }
  const userMessage = latestHumanIndex >= 0 ? items[latestHumanIndex] : undefined;
  // A complete OpenClaw transcript can contain function_call_output records
  // from much older turns. Those records must not turn a brand-new human
  // message into a protocol continuation, otherwise the browser adapter can
  // reuse the prior web conversation and answer stale context. Only outputs
  // that occur after the latest human turn belong to the active continuation.
  const functionCallOutputs = items.slice(latestHumanIndex + 1).filter((item) =>
    !!item && typeof item === "object" && (item as Record<string, unknown>).type === "function_call_output");
  const previousResponseId = typeof body.previous_response_id === "string" ? body.previous_response_id : undefined;
  // OpenClaw 2026.10+ can resend the full active tool transcript without a
  // previous_response_id. An output after the latest human turn is sufficient
  // protocol evidence that this request is the tool-result continuation.
  const isContinuation = functionCallOutputs.length > 0;
  // OpenClaw also issues small internal Responses requests for tasks such as
  // heartbeat/compaction synthesis. Those requests can contain exactly one
  // non-user `message` item and intentionally have no previous_response_id or
  // tool catalog. Treat that narrow shape as a valid auxiliary generation
  // request instead of rejecting it as a malformed human turn. Do not broaden
  // this to arbitrary assistant/system history: a multi-item transcript with
  // no human boundary is still invalid and should fail closed.
  const auxiliaryMessage = items.length === 1 && isOpenClawAuxiliaryMessage(items[0]);
  if (userMessage === undefined && !isContinuation && !auxiliaryMessage) {
    throw new TokenFreeError("AGENT_INVALID_REQUEST", "OpenClaw request needs a user message or a valid continuation");
  }
  return {
    model: typeof body.model === "string" ? canonicalRouterWebModel(body.model) : undefined,
    previousResponseId,
    isContinuation,
    currentUserMessage: userMessage,
    functionCallOutputs,
    rawInput: input,
  };
}

function isOpenClawAuxiliaryMessage(item: unknown): boolean {
  if (!item || typeof item !== "object") return false;
  const record = item as Record<string, unknown>;
  if (record.type !== "message") return false;
  if (record.role !== "system" && record.role !== "developer" && record.role !== "assistant") return false;
  if (typeof record.content === "string") return record.content.trim().length > 0;
  if (!Array.isArray(record.content)) return false;
  return record.content.some((part) => {
    if (typeof part === "string") return part.trim().length > 0;
    if (!part || typeof part !== "object") return false;
    const text = (part as Record<string, unknown>).text;
    return typeof text === "string" && text.trim().length > 0;
  });
}
