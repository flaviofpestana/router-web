import type {
  ContextHandoff,
  ModelDescriptor,
  ProviderCapabilities,
  ProviderExecutionContext,
  ProviderHealth,
  ProviderRequest,
  ProviderResult,
  RouteFamily,
} from "../core/types";

export interface ProviderAdapter {
  readonly id: string;
  readonly family: RouteFamily;
  capabilities(): Promise<ProviderCapabilities>;
  health(): Promise<ProviderHealth>;
  listModels(): Promise<ModelDescriptor[]>;
  run(request: ProviderRequest, context: ProviderExecutionContext): Promise<ProviderResult>;
  resume?(handoff: ContextHandoff, context: ProviderExecutionContext): Promise<ProviderResult>;
}

export class ProviderRegistry {
  readonly #adapters = new Map<string, ProviderAdapter>();

  register(adapter: ProviderAdapter): void {
    this.#adapters.set(adapter.id, adapter);
  }

  get(id: string): ProviderAdapter | undefined {
    return this.#adapters.get(id);
  }

  all(): ProviderAdapter[] {
    return [...this.#adapters.values()];
  }
}
