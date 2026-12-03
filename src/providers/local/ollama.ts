import { ProviderFailure } from "../../core/errors";
import type { ModelDescriptor, ProviderCapabilities, ProviderExecutionContext, ProviderHealth, ProviderRequest, ProviderResult } from "../../core/types";
import type { ProviderAdapter } from "../contracts";

function toPrompt(input: unknown): string {
  if (typeof input === "string") return input;
  if (Array.isArray(input)) {
    return input.map((item) => {
      if (typeof item === "string") return item;
      if (item && typeof item === "object") {
        const record = item as Record<string, unknown>;
        if (typeof record.content === "string") return `${record.role ?? "user"}: ${record.content}`;
      }
      return JSON.stringify(item);
    }).join("\n");
  }
  return JSON.stringify(input);
}

export class OllamaAdapter implements ProviderAdapter {
  readonly id: string;
  readonly family = "local" as const;
  constructor(private readonly options: { baseUrl?: string; model: string; id?: string; fetch?: typeof fetch }) {
    this.id = options.id ?? "ollama";
  }
  async capabilities(): Promise<ProviderCapabilities> {
    return { text: true, vision: false, tools: false, streaming: false, contextWindow: 4096, sensitiveAllowed: true };
  }
  async health(): Promise<ProviderHealth> { return { available: true }; }
  async listModels(): Promise<ModelDescriptor[]> { return [{ id: this.options.model, providerId: this.id, family: this.family }]; }
  async run(request: ProviderRequest, _context: ProviderExecutionContext): Promise<ProviderResult> {
    const response = await (this.options.fetch ?? fetch)(`${(this.options.baseUrl ?? "http://127.0.0.1:11434").replace(/\/$/, "")}/api/generate`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ model: request.model ?? this.options.model, prompt: toPrompt(request.input), stream: false, think: false }),
    });
    if (!response.ok) throw new ProviderFailure(`Ollama returned ${response.status}: ${(await response.text()).slice(0, 300)}`, false, response.status >= 500);
    const body = await response.json() as { response?: string; error?: string };
    if (body.error || typeof body.response !== "string" || !body.response.trim()) {
      throw new ProviderFailure("Ollama did not return usable response text", false, true);
    }
    return { output: body.response };
  }
}
