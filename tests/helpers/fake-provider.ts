import type { ProviderAdapter } from "../../src/providers/contracts";
import type { ModelDescriptor, ProviderCapabilities, ProviderExecutionContext, ProviderHealth, ProviderRequest, ProviderResult, RouteFamily } from "../../src/core/types";

export class FakeProvider implements ProviderAdapter {
  runs = 0;
  constructor(
    public readonly id: string,
    public readonly family: RouteFamily,
    private readonly modelId = `${id}-model`,
    private readonly healthValue: ProviderHealth = { available: true },
    private readonly capabilitiesValue: ProviderCapabilities = { text: true, vision: true, tools: true, streaming: true, contextWindow: 128000, sensitiveAllowed: true },
    private readonly result: ProviderResult = { output: "ok" },
  ) {}
  async capabilities(): Promise<ProviderCapabilities> { return this.capabilitiesValue; }
  async health(): Promise<ProviderHealth> { return this.healthValue; }
  async listModels(): Promise<ModelDescriptor[]> { return [{ id: this.modelId, providerId: this.id, family: this.family }]; }
  async run(_request: ProviderRequest, _context: ProviderExecutionContext): Promise<ProviderResult> { this.runs += 1; return this.result; }
}
