import { randomUUID, timingSafeEqual } from "node:crypto";
import { AdaptiveRouter } from "../core/router";
import { TokenFreeEngine } from "../core/engine";
import type { PrivacyClass } from "../core/types";
import { ProviderRegistry } from "../providers/contracts";
import { WebSafetyGovernor } from "../providers/web/governor";
import { TokenFreeDb } from "../storage/db";
import { StateRepository } from "../storage/state";
import { normalizeOpenClawRequest } from "../agents/openclaw/responses-compat";
import { modelListResponse, effortForModel, preferredProviderForModel, isKnownModel, canonicalRouterWebModel } from "./models";
import { responsesBodyFromChatCompletions, chatCompletionsResponseFromResponses, type ChatCompletionsBody } from "./chat-completions";
import { TokenFreeError } from "../core/errors";
import { nativeResponse, nativeResponseStream } from "./native-response";
import { withoutImageBlocks } from "../core/media-input";
import { extractWebAgentIdentity, isLocalIpQuestion, webHumanTurnText } from "../providers/web/tool-bridge";
import { formatRouterRequestAudit, requestIdFor, toolExecutionSummary, withRequestId, type ToolExecutionSummary } from "./observability";
import { RouterAuditLog } from "./audit-log";
import { ProviderDiagnostics, type CdpInspector } from "./provider-diagnostics";
import { routerWebUi } from "./ui";
import { anthropicMessagesResponseFromResponses, responsesBodyFromAnthropicMessages, type AnthropicMessagesBody } from "./anthropic-messages";

export type TokenFreeApp = {
  fetch(request: Request): Promise<Response>;
  close(): void;
};

const DEFAULT_MAX_REQUEST_BYTES = 16 * 1024 * 1024;

function validBearer(request: Request, token: string): boolean {
  const authorization = request.headers.get("authorization") ?? "";
  const provided = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
  const expectedBytes = Buffer.from(token);
  const actualBytes = Buffer.from(provided);
  return actualBytes.length === expectedBytes.length && timingSafeEqual(actualBytes, expectedBytes);
}

async function readJsonRequest(request: Request, maxBytes: number): Promise<Record<string, unknown>> {
  const declaredSize = Number(request.headers.get("content-length"));
  if (Number.isFinite(declaredSize) && declaredSize > maxBytes) {
    throw new TokenFreeError("AGENT_PAYLOAD_TOO_LARGE", "Request body exceeds the configured size limit");
  }
  if (!request.body) throw new TokenFreeError("AGENT_INVALID_REQUEST", "Missing JSON request body");
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      throw new TokenFreeError("AGENT_PAYLOAD_TOO_LARGE", "Request body exceeds the configured size limit");
    }
    chunks.push(value);
  }
  try {
    const parsed: unknown = JSON.parse(Buffer.concat(chunks.map((chunk) => Buffer.from(chunk)), total).toString("utf8"));
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("JSON object required");
    return parsed as Record<string, unknown>;
  } catch {
    throw new TokenFreeError("AGENT_INVALID_REQUEST", "Invalid JSON request body");
  }
}

function extractOutputText(output: unknown): string {
  if (typeof output === "string") return output;
  if (output && typeof output === "object") {
    const record = output as Record<string, unknown>;
    if (typeof record.output_text === "string") return record.output_text;
    if (Array.isArray(record.output)) {
      const texts: string[] = [];
      for (const item of record.output) {
        if (!item || typeof item !== "object") continue;
        const content = (item as Record<string, unknown>).content;
        if (!Array.isArray(content)) continue;
        for (const part of content) {
          if (part && typeof part === "object" && typeof (part as Record<string, unknown>).text === "string") {
            texts.push((part as Record<string, unknown>).text as string);
          }
        }
      }
      if (texts.length > 0) return texts.join("");
    }
  }
  return JSON.stringify(output);
}

function responsesPayload(id: string, model: string, text: string, status: "in_progress" | "completed") {
  const itemId = `msg_${id.replace(/[^a-zA-Z0-9]/g, "").slice(-20)}`;
  const item = {
    type: "message",
    id: itemId,
    status: status === "completed" ? "completed" : "in_progress",
    role: "assistant",
    content: status === "completed" ? [{ type: "output_text", text, annotations: [] }] : [],
  };
  return {
    response: {
      id,
      object: "response",
      created_at: Math.floor(Date.now() / 1000),
      status,
      model,
      output: status === "completed" ? [item] : [],
      usage: null,
    },
    item,
    itemId,
  };
}

function sseFrame(type: string, sequenceNumber: number, data: Record<string, unknown>): string {
  return `event: ${type}\ndata: ${JSON.stringify({ type, sequence_number: sequenceNumber, ...data })}\n\n`;
}

function logOversizedRequestShape(body: Record<string, unknown>): void {
  const tools = Array.isArray(body.tools) ? body.tools : [];
  const serializedBody = JSON.stringify(body);
  if (serializedBody.length < 200_000) return;
  const toolNames = tools.flatMap((tool): string[] => {
    if (!tool || typeof tool !== "object") return [];
    const record = tool as Record<string, unknown>;
    return typeof record.name === "string" ? [record.name] : [];
  });
  const inputChars = JSON.stringify(body.input ?? "").length;
  const instructionsChars = typeof body.instructions === "string" ? body.instructions.length : 0;
  const toolSchemaChars = JSON.stringify(tools).length;
  const largestTools = tools
    .flatMap((tool): Array<{ name: string; chars: number }> => {
      if (!tool || typeof tool !== "object") return [];
      const record = tool as Record<string, unknown>;
      return [{
        name: typeof record.name === "string" ? record.name : "unknown",
        chars: JSON.stringify(record).length,
      }];
    })
    .sort((a, b) => b.chars - a.chars)
    .slice(0, 15)
    .map(({ name, chars }) => `${name}:${chars}`)
    .join(",");
  console.warn(
    `[router-web] oversized request model=${String(body.model ?? "auto")} bodyChars=${serializedBody.length} inputChars=${inputChars} instructionsChars=${instructionsChars} toolCount=${tools.length} toolSchemaChars=${toolSchemaChars} largestTools=${largestTools} tools=${toolNames.join(",")}`,
  );
}

function responsesStream(id: string, model: string, text: string, routeMetadata?: Record<string, unknown>): Response {
  const started = responsesPayload(id, model, text, "in_progress");
  const completed = responsesPayload(id, model, text, "completed");
  let sequence = 0;
  const frames = [
    sseFrame("response.created", sequence++, { response: started.response }),
    sseFrame("response.output_item.added", sequence++, { output_index: 0, item: started.item }),
    sseFrame("response.content_part.added", sequence++, {
      item_id: started.itemId,
      output_index: 0,
      content_index: 0,
      part: { type: "output_text", text: "", annotations: [] },
    }),
    sseFrame("response.output_text.delta", sequence++, {
      item_id: started.itemId,
      output_index: 0,
      content_index: 0,
      delta: text,
    }),
    sseFrame("response.output_text.done", sequence++, {
      item_id: started.itemId,
      output_index: 0,
      content_index: 0,
      text,
    }),
    sseFrame("response.content_part.done", sequence++, {
      item_id: started.itemId,
      output_index: 0,
      content_index: 0,
      part: { type: "output_text", text, annotations: [] },
    }),
    sseFrame("response.output_item.done", sequence++, { output_index: 0, item: completed.item }),
    sseFrame("response.completed", sequence++, {
      response: { ...completed.response, ...(routeMetadata ? { router_web: routeMetadata } : {}) },
    }),
    "data: [DONE]\n\n",
  ].join("");
  return new Response(frames, {
    headers: {
      "content-type": "text/event-stream; charset=utf-8",
      "cache-control": "no-cache",
      connection: "keep-alive",
    },
  });
}

function humanUserTexts(input: unknown[]): string[] {
  return input.flatMap((item) => {
    const text = webHumanTurnText(item);
    return text === undefined ? [] : [text];
  });
}

function currentHumanUserText(input: unknown[]): string {
  return humanUserTexts(input).at(-1) ?? "";
}

function isModelIdentityQuestion(text: string): boolean {
  return /\b(qual|what|which)\b[\s\S]{0,40}\b(model|modelo)\b/i.test(text)
    || /\b(model|modelo)\b[\s\S]{0,40}\b(usando|using|rodando|running)\b/i.test(text);
}

function isAgentIdentityQuestion(text: string): boolean {
  return /\b(?:qual|como)\s+(?:é\s+)?(?:o\s+)?seu\s+nome\b/i.test(text)
    || /\b(?:quem\s+(?:é|e)\s+voc[eê]|who\s+are\s+you|what(?:'s| is)\s+your\s+name)\b/i.test(text);
}

function isSkillsInventoryQuestion(text: string): boolean {
  return /\b(?:skill|skills|habilidades?)\b/i.test(text)
    && /\b(?:quais|qual|listar|liste|dispon[ií]ve(?:l|is)|possui|tem|cat[aá]logo|available|list|have)\b/i.test(text);
}

function skillsInventoryAnswer(instructions: string | undefined): string | undefined {
  if (!instructions) return;
  const catalog = /<available_skills>\s*([\s\S]*?)\s*<\/available_skills>/iu.exec(instructions)?.[1];
  if (!catalog) return;
  const names = [...catalog.matchAll(/<name>\s*([^<]+?)\s*<\/name>/giu)]
    .map((match) => match[1]?.trim())
    .filter((name): name is string => Boolean(name));
  const unique = [...new Set(names)];
  if (!unique.length) return;
  const shown = unique.slice(0, 20);
  const remainder = unique.length - shown.length;
  return [
    `Tenho ${unique.length} Skills disponíveis no catálogo atual do OpenClaw.`,
    `Entre elas: ${shown.join(", ")}${remainder > 0 ? ` — e mais ${remainder}.` : "."}`,
  ].join("\n");
}

function agentIdentityAnswer(instructions: string | undefined): string | undefined {
  const identity = extractWebAgentIdentity(instructions);
  const name = identity?.match(/^Name:\s*(.+)$/im)?.[1]?.trim();
  if (!name) return;
  const emoji = identity?.match(/^Emoji:\s*(.+)$/im)?.[1]?.trim();
  return `Meu nome é ${name}${emoji ? ` ${emoji}` : ""}.`;
}

function modelIdentityAnswer(model: string | undefined): string {
  const id = model ?? "auto";
  if (id === "claude-web") return "Estou usando Claude Web via Router Web (router-web/claude-web).";
  if (id === "gemini-web") return "Estou usando Gemini Web via Router Web (router-web/gemini-web).";
  if (id.startsWith("chatgpt-web")) return `Estou usando ${id} via Router Web (router-web/${id}).`;
  if (id.endsWith("-web")) return `Estou usando ${id} via Router Web (router-web/${id}).`;
  if (id.startsWith("auto")) return `Estou usando Router Web em modo ${id}.`;
  return `Estou usando ${id} via Router Web.`;
}

async function providerDiagnostics(
  registry: ProviderRegistry,
  options: { deepProbe?: boolean } = {},
): Promise<Array<Record<string, unknown>>> {
  const deepProbe = options.deepProbe === true;
  const inspectAdapter = async (adapter: ReturnType<ProviderRegistry["all"]>[number]): Promise<Record<string, unknown>> => {
    let health: Record<string, unknown> = deepProbe
      ? { available: false, probe: "failed" }
      : { available: null, probe: "not_run" };
    let healthError: string | undefined;

    if (deepProbe) {
      try {
        let timer: ReturnType<typeof setTimeout> | undefined;
        const result = await Promise.race([
          adapter.health(),
          new Promise<never>((_, reject) => {
            timer = setTimeout(() => reject(new Error("provider health timeout")), 15_000);
          }),
        ]).finally(() => clearTimeout(timer));
        health = { ...result, probe: "live" };
      } catch (error) {
        healthError = error instanceof Error ? error.message : String(error);
      }
    }

    let models: string[] = [];
    let capabilities: Record<string, unknown> | undefined;
    try {
      const [modelList, providerCapabilities] = await Promise.all([
        adapter.listModels(),
        adapter.capabilities(),
      ]);
      models = modelList.map((model) => model.id);
      capabilities = { ...providerCapabilities };
    } catch (error) {
      healthError ??= error instanceof Error ? error.message : String(error);
    }

    return {
      id: adapter.id,
      family: adapter.family,
      ...health,
      models,
      ...(capabilities ? { capabilities } : {}),
      ...(healthError ? { error: healthError } : {}),
    };
  };

  if (!deepProbe) return Promise.all(registry.all().map(inspectAdapter));

  // Web health checks share one browser/CDP transport. Run explicit deep
  // probes one at a time so later probes do not burn their timeout while
  // waiting for the browser-wide CDP lease held by an earlier provider.
  const diagnostics: Array<Record<string, unknown>> = [];
  for (const adapter of registry.all()) {
    console.log(`[router-web] deep probe start ${adapter.id}`);
    diagnostics.push(await inspectAdapter(adapter));
    console.log(`[router-web] deep probe done ${adapter.id}`);
  }
  return diagnostics;
}

export function createTokenFreeApp(options: {
  dbPath?: string;
  registry?: ProviderRegistry;
  governor?: WebSafetyGovernor;
  agentId?: string;
  apiToken?: string;
  maxRequestBytes?: number;
  logger?: (line: string) => void;
  auditLog?: RouterAuditLog;
  providerDiagnostics?: ProviderDiagnostics;
  cdpInspector?: CdpInspector;
} = {}): TokenFreeApp {
  const apiToken = options.apiToken?.trim();
  const maxRequestBytes = options.maxRequestBytes ?? DEFAULT_MAX_REQUEST_BYTES;
  if (!Number.isSafeInteger(maxRequestBytes) || maxRequestBytes < 1) throw new Error("Invalid maximum request body size");
  const db = new TokenFreeDb(options.dbPath);
  const state = new StateRepository(db);
  const registry = options.registry ?? new ProviderRegistry();
  const router = new AdaptiveRouter(registry, state);
  const governor = options.governor ?? new WebSafetyGovernor(state);
  const engine = new TokenFreeEngine(router, registry, state, governor);
  const auditLog = options.auditLog ?? new RouterAuditLog();
  const diagnostics = options.providerDiagnostics ?? new ProviderDiagnostics();
  const continuations = new Map<string, { input: unknown[]; taskId: string; updated: number }>();
  const logger = options.logger ?? ((line: string) => console.info(line));

  return {
    async fetch(request: Request): Promise<Response> {
      const url = new URL(request.url);
      if (url.pathname === "/openclaw/v1" || url.pathname.startsWith("/openclaw/v1/")) {
        url.pathname = url.pathname.slice("/openclaw".length);
      }
      const requestId = requestIdFor(request);
      const startedAt = Date.now();
      // Chat Completions enters /v1/responses internally. Audit only that
      // canonical path so a chat request records one complete route event.
      const auditPath = url.pathname === "/v1/responses";
      let requestedModel: string | undefined;
      let finalProvider: string | undefined;
      let fallbackChain: string[] = [];
      let tools: ToolExecutionSummary[] = [];
      const finish = (response: Response): Response => {
        const completed = withRequestId(response, requestId);
        if (auditPath) {
          const event = auditLog.record({
            requestId,
            requestedModel,
            finalProvider,
            fallbackChain,
            tools,
            status: completed.status,
            latencyMs: Date.now() - startedAt,
          });
          diagnostics.record(event);
          logger(`[router-web] request ${formatRouterRequestAudit(event)}`);
        }
        return completed;
      };
      const anthopicApiKey = request.headers.get("x-api-key");
      const validAnthropicApiKey = url.pathname === "/v1/messages" && anthopicApiKey === apiToken;
      if (apiToken && !(request.method === "GET" && url.pathname === "/health") && !validBearer(request, apiToken) && !validAnthropicApiKey) {
        if (url.pathname === "/v1/messages") {
          return finish(Response.json({ type: "error", error: { type: "authentication_error", message: "API key required" } }, { status: 401 }));
        }
        if (url.pathname === "/v1/chat/completions") {
          return finish(Response.json({ error: {
            message: "Bearer authentication required",
            type: "authentication_error",
            param: null,
            code: "AGENT_UNAUTHORIZED",
          } }, { status: 401, headers: { "www-authenticate": "Bearer" } }));
        }
        return finish(Response.json({ error: { code: "AGENT_UNAUTHORIZED", message: "Bearer authentication required" } }, { status: 401, headers: { "www-authenticate": "Bearer" } }));
      }
      let requestBodyForError: Record<string, unknown> | undefined;
      try {
        if (request.method === "GET" && url.pathname === "/health") {
          return finish(Response.json({
            status: "ok",
            service: "router-web",
            version: "0.1.0",
            registered_providers: registry.all().map((provider) => provider.id),
          }));
        }
        if (request.method === "GET" && url.pathname === "/health/providers") {
          const deepProbe = url.searchParams.get("probe") === "deep";
          return finish(Response.json({
            status: "ok",
            service: "router-web",
            probe: deepProbe ? "deep" : "shallow",
            providers: await diagnostics.snapshot(registry, options.cdpInspector, deepProbe),
          }));
        }
        if (request.method === "GET" && url.pathname === "/health/logs") {
          return finish(Response.json({ status: "ok", events: auditLog.recent() }));
        }
        const probeMatch = /^\/health\/providers\/([a-z0-9-]+)\/probe$/.exec(url.pathname);
        if (request.method === "POST" && probeMatch) {
          const result = await diagnostics.probe(probeMatch[1]!, registry, options.cdpInspector, requestId);
          const event = auditLog.record(result.event);
          diagnostics.record(event);
          logger(`[router-web] request ${formatRouterRequestAudit(event)}`);
          return finish(Response.json(result.body, { status: result.status }));
        }
        if (request.method === "GET" && url.pathname === "/ui") {
          const hostname = url.hostname.toLowerCase();
          if (!["127.0.0.1", "localhost", "::1", "[::1]"].includes(hostname)) {
            return finish(Response.json({ error: { code: "AGENT_NOT_FOUND", message: "Not found" } }, { status: 404 }));
          }
          return finish(new Response(routerWebUi(), {
            headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" },
          }));
        }
        if (request.method === "GET" && url.pathname === "/v1/models") {
          return finish(Response.json(modelListResponse(new Set(registry.all().map((adapter) => adapter.id)))));
        }
        if (request.method === "POST" && url.pathname === "/v1/chat/completions") {
          // B07: Chat Completions clients are translated into the canonical
          // Responses contract and re-enter this same handler. Everything
          // (auth, fail-closed validation, identity/skills shortcuts,
          // routing) therefore stays single-source in /v1/responses.
          const chatBody = await readJsonRequest(request, maxRequestBytes) as Record<string, unknown>;
          requestBodyForError = { model: chatBody.model, keys: Object.keys(chatBody), input: (chatBody.messages ?? []) as unknown[] };
          const responsesBody = responsesBodyFromChatCompletions(chatBody as ChatCompletionsBody);
          const authorization = request.headers.get("authorization");
          const internalRequest = new Request(new URL("/v1/responses", request.url), {
            method: "POST",
            headers: { "content-type": "application/json", "x-request-id": requestId, "x-router-web-internal": "1", ...(authorization ? { authorization } : {}) },
            body: JSON.stringify(responsesBody),
          });
          const internalResponse = await this.fetch(internalRequest);
          return finish(await chatCompletionsResponseFromResponses(internalResponse, chatBody.stream === true));
        }
        if (request.method === "POST" && url.pathname === "/v1/messages") {
          // Anthropic Messages is translated into the same canonical Responses
          // handler. Provider routing and tool ownership remain single-source.
          const messagesBody = await readJsonRequest(request, maxRequestBytes) as Record<string, unknown>;
          requestBodyForError = { model: messagesBody.model, keys: Object.keys(messagesBody), input: (messagesBody.messages ?? []) as unknown[] };
          const responsesBody = responsesBodyFromAnthropicMessages(messagesBody as AnthropicMessagesBody);
          const authorization = request.headers.get("authorization");
          const internalAuthorization = authorization ?? (anthopicApiKey ? `Bearer ${anthopicApiKey}` : undefined);
          const internalRequest = new Request(new URL("/v1/responses", request.url), {
            method: "POST",
            headers: { "content-type": "application/json", "x-request-id": requestId, "x-router-web-internal": "1", ...(internalAuthorization ? { authorization: internalAuthorization } : {}) },
            body: JSON.stringify(responsesBody),
          });
          const internalResponse = await this.fetch(internalRequest);
          return finish(await anthropicMessagesResponseFromResponses(internalResponse, messagesBody.stream === true));
        }
        if (request.method === "POST" && url.pathname === "/v1/responses") {
          const body = await readJsonRequest(request, maxRequestBytes);
          requestBodyForError = body;
          requestedModel = typeof body.model === "string" ? body.model : "auto";
          if (body.model !== undefined && (typeof body.model !== "string" || !isKnownModel(canonicalRouterWebModel(body.model)))) {
            throw new TokenFreeError("AGENT_UNKNOWN_MODEL", "Unknown model; select an id returned by /v1/models");
          }
          logOversizedRequestShape(body);
          if (JSON.stringify(body).length >= 200_000 && Array.isArray(body.input)) {
            const userDiagnostics = body.input.flatMap((item, index) => {
              if (!item || typeof item !== "object") return [];
              const record = item as Record<string, unknown>;
              if (record.role !== "user" && record.type !== "input_text") return [];
              const text = record.type === "input_text" && typeof record.text === "string"
                ? record.text
                : typeof record.content === "string"
                  ? record.content
                  : JSON.stringify(record.content ?? "");
            return [{ index, marker: text.includes("<<<BEGIN_OPENCLAW_INTERNAL_CONTEXT>>>"), chars: text.length }];
            });
            console.warn("[router-web] user-turn diagnostics", JSON.stringify(userDiagnostics));
          }
          const normalized = normalizeOpenClawRequest(body);
          const metadata = typeof body.metadata === "object" && body.metadata
            ? body.metadata as Record<string, unknown>
            : {};
          for (const [id, saved] of continuations) {
            if (Date.now() - saved.updated > 20 * 60_000) continuations.delete(id);
          }
          const previous = normalized.previousResponseId ? continuations.get(normalized.previousResponseId) : undefined;
          // OpenClaw 2026.9.x sends the full conversation transcript again on
          // ordinary human turns. A previous_response_id can therefore outlive
          // this Router Web process (for example after a restart) without making
          // the request unrecoverable. Only protocol-level tool continuations
          // truly depend on our cached response state.
          if (normalized.previousResponseId && !previous && normalized.isContinuation) {
            throw new TokenFreeError("AGENT_INVALID_REQUEST", "Previous response is unavailable; resend the complete conversation history");
          }
          const metadataTaskId = typeof metadata.router_web_task_id === "string"
            ? metadata.router_web_task_id
            : typeof metadata.token_free_task_id === "string" ? metadata.token_free_task_id : undefined;
          const explicitTask = metadataTaskId ?? request.headers.get("session_id");
          if (previous && explicitTask && previous.taskId !== explicitTask) {
            throw new TokenFreeError("AGENT_INVALID_REQUEST", "Previous response belongs to another session");
          }
          const taskId = metadataTaskId
            ? metadataTaskId
            : request.headers.get("session_id") ?? previous?.taskId ?? randomUUID();
          const suppliedInput = Array.isArray(normalized.rawInput) ? normalized.rawInput
            : [{ role: "user", content: normalized.rawInput }];
          // OpenClaw resends the complete transcript on ordinary human turns.
          // Re-appending our cached response state in that case duplicates the
          // conversation on every request and can make long Telegram sessions
          // grow dramatically. Even a tool continuation can carry the full
          // transcript. Only prepend cached context when no human turn was
          // supplied, as in a delta containing just a tool result.
          const input = previous && normalized.isContinuation && normalized.currentUserMessage === undefined
            ? [...previous.input, ...suppliedInput]
            : suppliedInput;
          const turnId = randomUUID();
          const currentUserText = currentHumanUserText(suppliedInput);
          const shortcutInstructions = typeof body.instructions === "string" ? body.instructions : undefined;
          // Order matters: a skills-inventory question must resolve to the
          // catalog even when the same message also contains identity-style
          // phrasing ("qual seu nome e quais skills..."), so the catalog
          // shortcut runs before the identity shortcuts. Identity shortcuts
          // that cannot produce an answer still fall through, matching the
          // previous per-block behavior.
          const shortcutText = [
            isSkillsInventoryQuestion(currentUserText)
              ? skillsInventoryAnswer(shortcutInstructions)
              : undefined,
            isAgentIdentityQuestion(currentUserText)
              ? agentIdentityAnswer(shortcutInstructions)
              : undefined,
            isModelIdentityQuestion(currentUserText)
              ? modelIdentityAnswer(normalized.model)
              : undefined,
          ].find((text) => text !== undefined);
          if (shortcutText) {
            const responseId = `rw_${turnId}`;
            const responseModel = normalized.model ?? "auto";
            const completed = responsesPayload(responseId, responseModel, shortcutText, "completed").response;
            continuations.set(responseId, {
              input: [...input, ...(completed.output as unknown[])],
              taskId,
              updated: Date.now(),
            });
            finalProvider = "router-web-shortcut";
            const shortcutMetadata = { request_id: requestId, requested_model: responseModel, provider_id: finalProvider, fallback_chain: [], tool_execution: [] };
            if (body.stream === true) return finish(responsesStream(responseId, responseModel, shortcutText, shortcutMetadata));
            return finish(Response.json({ ...completed, router_web: shortcutMetadata }));
          }
          // Tool capability belongs to the current turn, not to the whole
          // session/model. Persisting it made a later plain message such as
          // "oi" inherit an old command request and reject pinned text-only
          // providers such as Gemini Web and Claude Web.
          const currentTurnRequiresTools = requestNeedsTools(body, suppliedInput, metadata);
          const isToolContinuation = Boolean(normalized.isContinuation
            && suppliedInput.some((item) => item && typeof item === "object"
              && (item as Record<string, unknown>).type === "function_call_output"));
          const requiresTools = currentTurnRequiresTools || isToolContinuation;
          const requiresVision = !normalized.isContinuation && !currentUserText?.trim()
            && withoutImageBlocks([normalized.currentUserMessage]).omitted > 0;
          const privacyClass = (["normal", "sensitive", "restricted"].includes(String(metadata.privacy_class))
            ? String(metadata.privacy_class)
            : "normal") as PrivacyClass;
          const effort = effortForModel(normalized.model);
          const preferredProviderId = preferredProviderForModel(normalized.model);
          const routed = await engine.run(
            { input, tools: Array.isArray(body.tools) ? body.tools : undefined,
              instructions: typeof body.instructions === "string" ? body.instructions : undefined,
              toolChoice: body.tool_choice,
              parallelToolCalls: typeof body.parallel_tool_calls === "boolean" ? body.parallel_tool_calls : undefined,
              metadata: {
                effort,
                previous_response_id: normalized.previousResponseId,
                continuation: normalized.isContinuation,
                requires_tools: requiresTools,
              } },
            { taskId, turnId, agentId: options.agentId ?? "openclaw", privacyClass },
            {
              privacyClass,
              requiresTools,
              requiresVision,
              preferredProviderId,
            },
          );
          const responseId = routed.result.id ?? `rw_${turnId}`;
          finalProvider = routed.providerId;
          fallbackChain = routed.fallbackChain;
          tools = toolExecutionSummary(input, routed.result.output);
          const selectedModel = normalized.model ?? "auto";
          // Preserve an explicitly selected Router Web alias when its preferred
          // provider actually handled the turn. This keeps effort variants such
          // as chatgpt-web-medium stable for OpenClaw. If a hard capability
          // forces a different provider, report the provider/model that really
          // produced the response so the reroute remains visible.
          const responseModel = selectedModel !== "auto" && preferredProviderId === routed.providerId
            ? selectedModel
            : routed.providerId.endsWith("-web") ? routed.providerId : routed.modelId;
          const routeMetadata = {
            ...(routed.result.metadata ?? {}),
            task_id: taskId,
            turn_id: turnId,
            requested_model: selectedModel,
            provider_id: routed.providerId,
            provider_model: routed.modelId,
            request_id: requestId,
            fallback_chain: fallbackChain,
            tool_execution: tools,
            rerouted: selectedModel !== "auto" && preferredProviderId !== undefined && preferredProviderId !== routed.providerId,
            effort,
          };
          const native = nativeResponse(routed.result.output, responseId, responseModel);
          const savedOutput = native?.output ?? [{ type: "message", role: "assistant", content: extractOutputText(routed.result.output) }];
          continuations.set(responseId, { input: [...input, ...(savedOutput as unknown[])], taskId, updated: Date.now() });
          if (continuations.size > 100) continuations.delete(continuations.keys().next().value!);
          if (native) {
            if (body.stream === true) return finish(nativeResponseStream({ ...native, router_web: routeMetadata }));
            return finish(Response.json({ ...native, router_web: routeMetadata }));
          }
          const text = extractOutputText(routed.result.output);
          if (body.stream === true) return finish(responsesStream(responseId, responseModel, text, routeMetadata));
          const completed = responsesPayload(responseId, responseModel, text, "completed").response;
          return finish(Response.json({
            ...completed,
            router_web: routeMetadata,
          }));
        }
        return finish(Response.json({ error: { code: "AGENT_NOT_FOUND", message: "Not found" } }, { status: 404 }));
      } catch (error) {
        const code = error instanceof TokenFreeError ? error.code : "AGENT_INTERNAL";
        const status = code === "PROVIDER_CONTEXT_OVERFLOW"
          ? 413
          : code === "AGENT_PAYLOAD_TOO_LARGE" ? 413
          : code === "AGENT_INVALID_REQUEST" || code === "AGENT_UNKNOWN_MODEL" || code === "ROUTER_SELECTED_ROUTE_INCOMPATIBLE"
          ? 400
          : code === "ROUTER_NO_ELIGIBLE_ROUTE" || code === "PROVIDER_POST_DISPATCH_AMBIGUITY"
            || code === "PROVIDER_BROWSER_ATTENTION_REQUIRED" ? 409 : 500;
        const details = error instanceof TokenFreeError ? error.details : undefined;
        if (requestBodyForError) {
          const input = requestBodyForError.input;
          const inputItems = Array.isArray(input) ? input : input === undefined ? [] : [input];
          const inputShape = inputItems.map((item) => {
            if (typeof item === "string") return "string";
            if (!item || typeof item !== "object") return typeof item;
            const record = item as Record<string, unknown>;
            const content = Array.isArray(record.content) ? record.content : [];
            const contentTypes = content.flatMap((part) =>
              part && typeof part === "object" && typeof (part as Record<string, unknown>).type === "string"
                ? [(part as Record<string, unknown>).type as string]
                : []);
            const contentChars = typeof record.content === "string"
              ? record.content.length
              : JSON.stringify(record.content ?? "").length;
            return [
              typeof record.type === "string" ? `type:${record.type}` : "type:?",
              typeof record.role === "string" ? `role:${record.role}` : "role:?",
              `contentTypes:${contentTypes.join(",") || "-"}`,
              `contentChars:${contentChars}`,
            ].join(";");
          });
          console.warn("[router-web] request failed", JSON.stringify({
            requestId,
            code,
            ...(code === "PROVIDER_BROWSER_ATTENTION_REQUIRED" ? { reason: details?.reason } : {}),
            status,
            model: typeof requestBodyForError.model === "string" ? requestBodyForError.model : undefined,
            keys: Object.keys(requestBodyForError).sort(),
            inputShape,
            toolCount: Array.isArray(requestBodyForError.tools) ? requestBodyForError.tools.length : 0,
            hasPreviousResponseId: typeof requestBodyForError.previous_response_id === "string",
            stream: requestBodyForError.stream === true,
          }));
        }
        const message = error instanceof Error ? error.message : String(error);
        if (url.pathname === "/v1/messages") {
          return finish(Response.json({ type: "error", error: {
            type: status >= 500 ? "api_error" : "invalid_request_error",
            message,
          } }, { status }));
        }
        if (url.pathname === "/v1/chat/completions") {
          return finish(Response.json({ error: {
            message,
            type: status === 413 ? "request_too_large"
              : status >= 500 ? "server_error" : "invalid_request_error",
            param: null,
            code,
            ...(details ? { details } : {}),
          } }, { status }));
        }
        return finish(Response.json({
          error: {
            code,
            message,
            ...(details ? { details } : {}),
          },
        }, { status }));
      }
    },
    close() { db.close(); },
  };
}
export function requestNeedsTools(
  body: Record<string, unknown>,
  input: unknown[],
  metadata: Record<string, unknown>,
): boolean {
  if (body.tool_choice === "required" || metadata.router_web_requires_tools === true || metadata.token_free_requires_tools === true) return true;
  const hasToolCatalog = Array.isArray(body.tools) && body.tools.length > 0;
  // OpenClaw 2026.9.x can send the complete transcript in `input` on every
  // Responses request. Tool capability belongs to the current human turn,
  // so scanning the whole transcript makes an old command contaminate a
  // later plain message such as "oi". Internal runtime-context carriers are
  // also encoded as `user` items and must not become the current human turn.
  // Protocol-level function_call_output continuations are handled by the
  // caller before routing.
  const humanTurns = humanUserTexts(input);
  // Fenced Markdown and JSON are reference material, not a command
  // request. Preserve it in the model input and exclude it from intent checks.
  const withoutReferenceBlocks = (text: string) =>
    text.replace(/^[ \t]*```(?:markdown|md|json)[ \t]*\r?\n[\s\S]*?^[ \t]*```[ \t]*\r?$/gim, "");
  const current = withoutReferenceBlocks(humanTurns.at(-1) ?? "")
    .replace(/\b(?:sem|não|nao)\s+(?:usar?|utilizar?|chamar?|acionar?)\s+(?:as?\s+)?ferramentas?\b/giu, "");
  const previous = withoutReferenceBlocks(humanTurns.at(-2) ?? "");
  const commandStatusQuestion = /^(?:voc[eê]\s+)?(?:n[aã]o\s+)?(?:(?:est[aá]\s+)?conseguindo|conseguiu|consegue)\s+executar\s+(?:(?:o|os)\s+)?comandos?(?:\s+(?:acima|anterior(?:es)?))?\s*\?$/iu;
  if (commandStatusQuestion.test(current.trim())) return false;
  if (hasToolCatalog && isLocalIpQuestion(current)
    && (body.tools as Array<{ name?: unknown } | null>).some((tool) => tool?.name === "exec")) return true;
  // An inbound envelope may label its JSON as an ordinary fenced block.
  // A title plus reference JSON and a bare greeting do not ask for a tool.
  const framedGreeting = /^[ \t]*([^\r\n]+)[ \t]*\r?\n[ \t]*\x60{3}(?:json)?[ \t]*\r?\n\s*\{[\s\S]*?\}\s*\r?\n[ \t]*\x60{3}[ \t]*\r?\n\s*(?:oi|ol[aá]|bom dia|boa tarde|boa noite)[!?.\s]*$/iu
    .exec(humanTurns.at(-1) ?? "");
  if (framedGreeting && !/\b(?:execute|executar|rode|rodar|run|use|usar|chame|chamar|call)\b/i.test(framedGreeting[1]!)) {
    return false;
  }
  if (hasToolCatalog) {
    const toolNames = (body.tools as unknown[])
      .map((tool) => tool && typeof tool === "object" ? String((tool as Record<string, unknown>).name ?? "") : "")
      .filter(Boolean);
    const normalizedCurrent = current.toLowerCase();
    if (toolNames.some((name) => normalizedCurrent.includes(name.toLowerCase()))) return true;
    if (/\b(use|usar|utilize|utilizar|chame|chamar|call)\b[\s\S]{0,80}\b(tool|ferramenta|fun[cç][aã]o|function)\b/i.test(current)) return true;
  }
  // Text-only pinned models make OpenClaw omit the tool catalog. Detect
  // explicit command intent anyway so the router can reject the incompatible
  // route instead of sending the request to Gemini/Claude as ordinary text.
  const machineInspection = /\b(configura[cç][aã]o|hardware|cpu|processador|ram|mem[oó]ria|gpu|placa de v[ií]deo|disco|armazenamento)\b[\s\S]{0,45}\b(m[aá]quina|computador|pc|host|sistema)?\b/i;
  const strongToolIntent = /\b(execute|executar|rode|rodar|run|comando|command|terminal|shell|uname|powershell|bash|read|ler|write|escrever|edit|editar|web_search|web_fetch|pesquisar|buscar|view_image|imagem|memory_search|memory_get|mem[oó]ria)\b/i;
  const toolIntent = /\b(execute|executar|rode|rodar|run|comando|command|terminal|shell|read|ler|write|escrever|edit|editar|arquivo|file|diret[oó]rio|directory|web_search|web_fetch|pesquisar|buscar|view_image|imagem|memory_search|memory_get|mem[oó]ria|verifique|verificar|inspect|uname|powershell|bash)\b/i;
  if (machineInspection.test(current)) return true;
  if ((hasToolCatalog ? toolIntent : strongToolIntent).test(current)) return true;
  const explicitContinuation = /\b(continue|prossiga|prosseguir|retome|retomar|resume|retry|tente novamente|tente de novo|try again|again|repita|repeat)\b/i;
  if (!explicitContinuation.test(current)) return false;
  return (hasToolCatalog ? toolIntent : strongToolIntent).test(previous);
}
