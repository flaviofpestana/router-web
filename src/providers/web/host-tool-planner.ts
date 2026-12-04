import { ProviderFailure } from "../../core/errors";
import type { ProviderExecutionContext, ProviderRequest, ProviderResult } from "../../core/types";
import {
  compactWebToolCatalog,
  isLocalIpQuestion,
  latestHumanUserText,
  parseWebToolCall,
  type ToolDefinition,
  webToolPlannerTranscript,
} from "./tool-bridge";

type PlannerOptions = {
  baseUrl?: string;
  model: string;
  fetch?: typeof fetch;
  timeoutMs?: number;
};

const CORE_TOOLS = new Set([
  "exec", "terminal", "read", "write", "edit", "apply_patch", "ls",
  "web_search", "web_fetch", "view_image", "memory_search", "memory_get",
  "chatbotx__search_tools", "chatbotx__call_tool",
]);

const HINTS: Array<{ pattern: RegExp; names: string[] }> = [
  { pattern: /\b(exec|execute|executar|rode|rodar|run|command|comando|shell|terminal|bash|powershell|uname)\b/i, names: ["exec", "terminal"] },
  { pattern: /\b(configura[cç][aã]o|hardware|cpu|processador|ram|mem[oó]ria|gpu|placa de v[ií]deo|disco|armazenamento)\b/i, names: ["exec", "terminal"] },
  { pattern: /\b(read|ler|arquivo|file|diret[oó]rio|directory|listar|list)\b/i, names: ["read", "ls"] },
  { pattern: /\b(write|escrever|salvar|save|editar|edit|patch|alterar|modificar)\b/i, names: ["write", "edit", "apply_patch"] },
  { pattern: /\b(web|internet|pesquis|buscar|search|site|url|http|not[ií]cia)\b/i, names: ["web_search", "web_fetch"] },
  { pattern: /\b(imagem|image|foto|picture|screenshot)\b/i, names: ["view_image"] },
  { pattern: /\b(mem[oó]ria|memory|lembr|recorda|recall)\b/i, names: ["memory_search", "memory_get"] },
  { pattern: /\b(chatbotx|whatsapp|instagram|contato|contact|flow|fluxo|broadcast)\b/i, names: ["chatbotx__search_tools", "chatbotx__call_tool"] },
];

function words(value: string): Set<string> {
  return new Set(value.toLowerCase().split(/[^a-z0-9_À-ÿ]+/u).filter((token) => token.length >= 3));
}

function scoreTool(tool: ToolDefinition, query: string, queryWords: Set<string>): number {
  const name = tool.name.toLowerCase();
  let score = CORE_TOOLS.has(tool.name) ? 8 : 0;
  if (query.includes(name)) score += 100;
  for (const part of name.split(/[_-]+/)) {
    if (part.length >= 3 && queryWords.has(part)) score += 12;
  }
  const descriptionWords = words(tool.description ?? "");
  for (const token of queryWords) if (descriptionWords.has(token)) score += 2;
  for (const hint of HINTS) {
    if (hint.pattern.test(query) && hint.names.includes(tool.name)) score += 40;
  }
  return score;
}

function requestedNode(request: ProviderRequest): string | undefined {
  const text = latestHumanUserText(request.input) ?? "";
  return text.match(/\bPC-[a-z0-9]+(?:-[a-z0-9]+)*\b/i)?.[0]?.toUpperCase();
}

// Operator-verified execution environments for the paired nodes in this
// deployment. Unknown nodes must not inherit a Linux diagnostic.
const pairedNodePlatforms = new Map([
  ["PC-CASA", { shell: "Windows/PowerShell", diagnostic: "Get-CimInstance Win32_OperatingSystem with Select-Object and ConvertTo-Json -Compress",
    avoid: "Linux commands, Linux paths and full systeminfo output" }],
  ["PC-ATENDIMENTO", { shell: "Linux/WSL2 with bash", diagnostic: "lscpu", avoid: "Windows-native PowerShell syntax and drive paths" }],
]);

function execArguments(command: string, request: ProviderRequest): Record<string, string> {
  const node = requestedNode(request);
  if (!node) return { command };
  const exec = compactWebToolCatalog(request.tools).find((tool) => tool.name === "exec");
  const properties = (exec?.parameters as { properties?: Record<string, unknown> } | undefined)?.properties;
  if (!properties?.node || !properties.host) {
    throw new ProviderFailure("The declared exec tool cannot target the requested node", false, false);
  }
  return { command, host: "node", node };
}

export function selectPlannerToolCandidates(
  tools: unknown[] | undefined,
  transcript: string,
  maxCandidates = 16,
): ToolDefinition[] {
  const catalog = compactWebToolCatalog(tools);
  if (!catalog.length) return [];
  const query = transcript.toLowerCase().slice(-8_000);
  const queryWords = words(query);
  // OpenClaw's `terminal` tool controls pre-existing interactive sessions.
  // Ordinary shell requests must use `exec`, which creates its own process.
  // Otherwise the model can pick terminal and fail with "session unavailable".
  const needsInteractiveSession = /\b(?:terminal session|sess[aã]o (?:de )?terminal|shared terminal|terminal compartilhado|action=list)\b/i.test(query);
  const selectable = catalog.some((tool) => tool.name === "exec") && !needsInteractiveSession
    ? catalog.filter((tool) => tool.name !== "terminal")
    : catalog;
  return selectable
    .map((tool, index) => ({ tool, index, score: scoreTool(tool, query, queryWords) }))
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .slice(0, maxCandidates)
    .map(({ tool }) => tool);
}

const EXACT_EXTERNAL_RESULT = "Return only the exact external result supplied by the local application. Add no label, explanation, interpretation, Markdown, prefix, or suffix.";

function deterministicLocalIp(
  request: ProviderRequest,
  context: ProviderExecutionContext,
): ProviderResult | undefined {
  if (request.metadata?.continuation === true
    || !isLocalIpQuestion(latestHumanUserText(request.input) ?? "")
    || !compactWebToolCatalog(request.tools).some((tool) => tool.name === "exec")) return;
  const node = requestedNode(request);
  const platform = node ? pairedNodePlatforms.get(node) : undefined;
  if (node && !platform) {
    throw new ProviderFailure("The requested node's shell is unknown for automatic IP inspection", false, false);
  }
  const command = platform?.shell === "Windows/PowerShell"
    ? 'powershell.exe -NoProfile -NonInteractive -Command "Get-NetIPAddress -AddressFamily IPv4 -AddressState Preferred | Where-Object IPAddress -ne \'' + "127.0.0.1' | Select-Object -ExpandProperty IPAddress\""
    : "hostname -I";
  return parseWebToolCall(
    JSON.stringify({ name: "exec", arguments: execArguments(command, request) }),
    request.tools,
    context,
    { allowBareJson: true },
  );
}

function deterministicHostname(
  transcript: string,
  candidates: ToolDefinition[],
  request: ProviderRequest,
  context: ProviderExecutionContext,
): ProviderResult | undefined {
  if (/\bexternal_result\b/i.test(transcript)) return;
  const asksHostname = /\bhostname\b|\bnome do host\b/i.test(transcript)
    && /\b(?:computador|m[aá]quina|pc|host|sistema|terminal)\b/i.test(transcript);
  if (!asksHostname || !candidates.some((candidate) => candidate.name === "exec")) return;
  const result = parseWebToolCall(
    JSON.stringify({ name: "exec", arguments: execArguments("hostname", request) }),
    request.tools,
    context,
    { allowBareJson: true },
  );
  if (!result) return;
  return { ...result, metadata: { ...(result.metadata ?? {}), tool_planner: "deterministic/hostname" } };
}

function plannerPrompt(transcript: string, candidates: ToolDefinition[], node?: string): string {
  const boundedTranscript = transcript.length <= 8_000 ? transcript : transcript.slice(-8_000);
  const platform = node ? pairedNodePlatforms.get(node) : undefined;
  return [
    "You are Router Web's local function selector.",
    "Do not answer the user and do not execute anything.",
    "Choose one candidate function only when another external operation is required.",
    'Return JSON only: {"name":"<candidate name or none>","arguments":{...},"final_instruction":"<brief synthesis instruction or empty string>"}',
    'If an external_result already satisfies the request, return name "none" and set final_instruction to a brief instruction for another response model describing how to answer the user from the supplied result. Do not mention tool availability in final_instruction.',
    "Never repeat a completed function unless the user explicitly asked to repeat it or the result shows it failed.",
    ...(node ? [`The requested node is ${node}. For remote execution set node to that exact value and host to "node". If it is unavailable, report the failure; never substitute the local host.`] : []),
    ...(platform ? [`Target platform: ${platform.shell}. Use compatible commands such as ${platform.diagnostic}; avoid ${platform.avoid}.`]
      : node ? ["The target shell is unknown. Do not infer a shell from the local host."] : []),
    `Candidate functions: ${JSON.stringify(candidates)}`,
    `Conversation transcript: ${boundedTranscript}`,
  ].join("\n\n");
}

function deterministicMachineInspection(
  transcript: string,
  candidates: ToolDefinition[],
  request: ProviderRequest,
  context: ProviderExecutionContext,
): ProviderResult | undefined {
  if (/external_result\b/i.test(transcript)) return;
  const asksForMachine = /\b(configura[cç][aã]o|hardware|cpu|processador|ram|mem[oó]ria|gpu|placa de v[ií]deo|disco|armazenamento)\b/i.test(transcript)
    && /\b(m[aá]quina|computador|pc|host|sistema)\b/i.test(transcript);
  if (!asksForMachine || !candidates.some((candidate) => candidate.name === "exec")) return;
  const node = requestedNode(request);
  const platform = node ? pairedNodePlatforms.get(node) : undefined;
  if (node && !platform) {
    throw new ProviderFailure("The requested node's shell is unknown for automatic hardware inspection", false, false);
  }
  const command = platform?.shell === "Windows/PowerShell" ? [
    "powershell.exe -NoProfile -NonInteractive -Command \"",
    "Get-CimInstance Win32_OperatingSystem | Select-Object Caption,Version,BuildNumber,FreePhysicalMemory,TotalVisibleMemorySize | ConvertTo-Json -Compress; ",
    "Get-CimInstance Win32_Processor | Select-Object Name,NumberOfCores,NumberOfLogicalProcessors | ConvertTo-Json -Compress\"",
  ].join("") : [
    "printf '=== OS/KERNEL ===\\n'", "uname -a",
    "printf '\\n=== CPU ===\\n'", "lscpu",
    "printf '\\n=== MEMORY ===\\n'", "free -h",
    "printf '\\n=== STORAGE ===\\n'", "df -h / /mnt/c 2>/dev/null || df -h /",
    "printf '\\n=== GPU ===\\n'", "nvidia-smi --query-gpu=name,memory.total,memory.used,driver_version --format=csv,noheader 2>/dev/null || true",
  ].join("; ");
  const result = parseWebToolCall(
    JSON.stringify({ name: "exec", arguments: execArguments(command, request) }),
    request.tools,
    context,
    { allowBareJson: true },
  );
  if (!result) return;
  return {
    ...result,
    metadata: { ...(result.metadata ?? {}), tool_planner: "deterministic/machine-inspection" },
  };
}

function deterministicExplicitExec(
  transcript: string,
  candidates: ToolDefinition[],
  request: ProviderRequest,
  context: ProviderExecutionContext,
): ProviderResult | undefined {
  // Once OpenClaw has returned a real tool result, continuation planning must
  // decide whether another operation is needed; never replay the original
  // explicit command just because it still appears earlier in the transcript.
  if (/\bexternal_result\b/i.test(transcript)) return;
  if (!candidates.some((candidate) => candidate.name === "exec")) return;

  // Keep this path intentionally narrow: it only applies when the user names
  // the exec tool and explicitly marks the following text as the exact command.
  // Ambiguous natural-language requests still go through the local planner.
  const namesExecTool = /\b(?:ferramenta|tool)(?:\s+local)?\s+[`'\"]?exec[`'\"]?\b/i.test(transcript);
  if (!namesExecTool) return;
  const match = transcript.match(
    /\b(?:execute|executar|rode|rodar|run)\s+(?:exatamente|exactly)\s*:\s*([^\r\n]+?)(?=(?:\.\s*(?:depois|ent[aã]o|ap[oó]s|responda|retorne|mostre|diga|then|after|reply|respond|return|output)\b)|$)/i,
  );
  let command = match?.[1]?.trim();
  if (!command || command.length > 2_000) return;
  if ((command.startsWith("`") && command.endsWith("`"))
    || (command.startsWith('"') && command.endsWith('"'))
    || (command.startsWith("'") && command.endsWith("'"))) {
    command = command.slice(1, -1).trim();
  }
  if (!command) return;

  const result = parseWebToolCall(
    JSON.stringify({ name: "exec", arguments: execArguments(command, request) }),
    request.tools,
    context,
    { allowBareJson: true },
  );
  if (!result) return;
  return {
    ...result,
    metadata: { ...(result.metadata ?? {}), tool_planner: "deterministic/explicit-exec" },
  };
}

function postToolResponseInstruction(transcript: string): string | undefined {
  const match = transcript.match(
    /\b(?:depois|ent[aã]o|ap[oó]s(?: isso)?|em seguida|then|after(?: that)?|afterwards)\b\s*[,.:;-]?\s*([^\r\n]+)$/i,
  );
  const instruction = match?.[1]?.trim();
  if (!instruction || instruction.length > 1_000) return;
  return instruction;
}

export class HostToolPlanner {
  private readonly finalInstructions = new Map<string, string>();

  constructor(private readonly options: PlannerOptions) {}

  takeFinalInstruction(taskId: string): string | undefined {
    const value = this.finalInstructions.get(taskId);
    this.finalInstructions.delete(taskId);
    return value;
  }

  private rememberSingleToolFinalInstruction(taskId: string, transcript?: string): void {
    const exactResultOnly = transcript
      ? /\b(?:responda|retorne|mostre|diga|reply|respond|return|output)\s+(?:somente|apenas|only)\b/i.test(transcript)
      : false;
    const requestedResponse = transcript ? postToolResponseInstruction(transcript) : undefined;
    this.finalInstructions.set(
      taskId,
      exactResultOnly
        ? EXACT_EXTERNAL_RESULT
        : requestedResponse
          ?? "Answer the user's request using only the actual external result supplied by the local application. Do not claim that any additional operation ran.",
    );
  }

  private finishFromExistingResult(taskId: string, reason: string): void {
    this.finalInstructions.set(
      taskId,
      "Answer the user's request using only the actual external result already supplied by the local application. Do not claim that any additional operation ran.",
    );
    console.warn(`[router-web] local tool planner fallback task=${taskId} reason=${reason}`);
  }

  async plan(request: ProviderRequest, context: ProviderExecutionContext): Promise<ProviderResult | undefined> {
    const transcript = webToolPlannerTranscript(request.input);
    const hasExternalResult = /\bexternal_result\b/i.test(transcript);
    const candidates = selectPlannerToolCandidates(request.tools, transcript);
    if (!candidates.length) return;
    // An exact user command takes precedence over narrower natural-language
    // shortcuts. Wording in the requested explanation must not truncate it.
    const explicitExec = deterministicExplicitExec(transcript, candidates, request, context);
    if (explicitExec) {
      this.rememberSingleToolFinalInstruction(context.taskId, transcript);
      return explicitExec;
    }
    const localIp = hasExternalResult ? undefined : deterministicLocalIp(request, context);
    if (localIp) {
      this.finalInstructions.set(context.taskId, EXACT_EXTERNAL_RESULT);
      return localIp;
    }
    const hostname = deterministicHostname(transcript, candidates, request, context);
    if (hostname) {
      this.rememberSingleToolFinalInstruction(context.taskId, transcript);
      return hostname;
    }
    const deterministic = deterministicMachineInspection(transcript, candidates, request, context);
    if (deterministic) {
      this.rememberSingleToolFinalInstruction(context.taskId, transcript);
      return deterministic;
    }
    let response: Response;
    try {
      response = await (this.options.fetch ?? fetch)(
        `${(this.options.baseUrl ?? "http://127.0.0.1:11434").replace(/\/$/, "")}/api/generate`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          // The first local Ollama turn may need to load the planner model.
          // Eight seconds was too short on the deployed machine and caused
          // valid web providers to fail before browser execution began.
          signal: AbortSignal.timeout(this.options.timeoutMs ?? 30_000),
          body: JSON.stringify({
            model: this.options.model,
            prompt: plannerPrompt(transcript, candidates, requestedNode(request)),
            stream: false,
            think: false,
            format: "json",
            options: { num_ctx: 4096, temperature: 0 },
          }),
        },
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (hasExternalResult) {
        this.finishFromExistingResult(context.taskId, `request-failed:${message}`);
        return;
      }
      throw new ProviderFailure(`Local tool planner request failed: ${message}`, false, true);
    }
    if (!response.ok) {
      if (hasExternalResult) {
        this.finishFromExistingResult(context.taskId, `http-${response.status}`);
        return;
      }
      throw new ProviderFailure(
        `Local tool planner returned ${response.status}: ${(await response.text()).slice(0, 300)}`,
        false,
        response.status >= 500,
      );
    }
    const body = await response.json() as { response?: unknown; error?: unknown };
    if (body.error || typeof body.response !== "string" || !body.response.trim()) {
      if (hasExternalResult) {
        this.finishFromExistingResult(context.taskId, "unusable-json");
        return;
      }
      throw new ProviderFailure("Local tool planner did not return usable JSON", false, true);
    }

    let payload: { name?: unknown; arguments?: unknown; final_instruction?: unknown };
    try {
      payload = JSON.parse(body.response) as { name?: unknown; arguments?: unknown; final_instruction?: unknown };
    } catch {
      if (hasExternalResult) {
        this.finishFromExistingResult(context.taskId, "invalid-json");
        return;
      }
      throw new ProviderFailure("Local tool planner returned invalid JSON", false, true);
    }
    const name = typeof payload.name === "string" ? payload.name : "";
    if (name === "none") {
      const instruction = typeof payload.final_instruction === "string" ? payload.final_instruction.trim() : "";
      this.finalInstructions.set(
        context.taskId,
        instruction || "Answer the user concisely using only the supplied result from the local application.",
      );
      return;
    }
    this.finalInstructions.delete(context.taskId);
    const candidateNames = new Set(candidates.map((candidate) => candidate.name));
    if (!candidateNames.has(name)) {
      if (hasExternalResult) {
        this.finishFromExistingResult(context.taskId, `unavailable-candidate:${name || "missing"}`);
        return;
      }
      throw new ProviderFailure(`Local tool planner selected unavailable candidate: ${name || "<missing>"}`, false, true);
    }
    if (!payload.arguments || typeof payload.arguments !== "object" || Array.isArray(payload.arguments)) {
      if (hasExternalResult) {
        this.finishFromExistingResult(context.taskId, `invalid-arguments:${name}`);
        return;
      }
      throw new ProviderFailure(`Local tool planner returned invalid arguments for ${name}`, false, true);
    }

    const node = requestedNode(request);
    const args = payload.arguments as Record<string, unknown>;
    if (node && (name === "exec" || name === "terminal")
      && (args.host !== "node" || typeof args.node !== "string" || args.node.toUpperCase() !== node)) {
      throw new ProviderFailure("The tool call did not target the requested node", false, false);
    }
    const result = parseWebToolCall(
      JSON.stringify({ name, arguments: payload.arguments }),
      request.tools,
      context,
      { allowBareJson: true },
    );
    if (!result) throw new ProviderFailure("Local tool planner did not produce a function call", false, true);
    return {
      ...result,
      metadata: { ...(result.metadata ?? {}), tool_planner: `ollama/${this.options.model}` },
    };
  }
}
