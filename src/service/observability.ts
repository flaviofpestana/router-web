import { randomUUID } from "node:crypto";

export const REQUEST_ID_HEADER = "x-request-id";
const REQUEST_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;

export type ToolExecutionSummary = { name: string; status: "requested" | "returned" | "error" };

type RouterRequestAuditInput = {
  requestId: string;
  requestedModel?: string;
  finalProvider?: string | null;
  fallbackChain?: string[];
  tools?: ToolExecutionSummary[];
  status: number;
  latencyMs: number;
};

export function requestIdFor(request: Request): string {
  const supplied = request.headers.get(REQUEST_ID_HEADER)?.trim();
  return supplied && REQUEST_ID_PATTERN.test(supplied) ? supplied : randomUUID();
}

export function withRequestId(response: Response, requestId: string): Response {
  const headers = new Headers(response.headers);
  headers.set(REQUEST_ID_HEADER, requestId);
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

/** Serializes an allowlisted audit event. Never add request or provider content here. */
export function formatRouterRequestAudit<T extends RouterRequestAuditInput>(input: T): string {
  return JSON.stringify({
    event: "request.completed",
    requestId: input.requestId,
    requestedModel: input.requestedModel ?? "auto",
    finalProvider: input.finalProvider ?? null,
    fallbackChain: input.fallbackChain ?? [],
    tools: input.tools ?? [],
    status: input.status,
    latencyMs: Math.max(0, Math.round(input.latencyMs)),
  });
}

export function toolExecutionSummary(input: unknown[], output: unknown): ToolExecutionSummary[] {
  const callNames = new Map<string, string>();
  for (const item of input) {
    if (!item || typeof item !== "object") continue;
    const record = item as Record<string, unknown>;
    if (record.type === "function_call" && typeof record.call_id === "string" && typeof record.name === "string") {
      callNames.set(record.call_id, record.name);
    }
  }
  const summary: ToolExecutionSummary[] = [];
  for (const item of input) {
    if (!item || typeof item !== "object") continue;
    const record = item as Record<string, unknown>;
    if (record.type === "function_call_output" && typeof record.call_id === "string") {
      summary.push({ name: callNames.get(record.call_id) ?? "unknown", status: "returned" });
    }
  }
  if (output && typeof output === "object" && Array.isArray((output as Record<string, unknown>).output)) {
    for (const item of (output as Record<string, unknown>).output as unknown[]) {
      if (!item || typeof item !== "object") continue;
      const record = item as Record<string, unknown>;
      if (record.type === "function_call" && typeof record.name === "string") {
        summary.push({ name: record.name, status: "requested" });
      }
    }
  }
  return summary;
}
