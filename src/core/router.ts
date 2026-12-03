import { TokenFreeError } from "./errors";
import type { RouteCandidate, RouteFamily, RouteRequirements } from "./types";
import type { ProviderAdapter, ProviderRegistry } from "../providers/contracts";
import type { StateRepository } from "../storage/state";

const FAMILY_ORDER: RouteFamily[] = ["web", "api", "local"];

export class AdaptiveRouter {
  constructor(
    private readonly registry: ProviderRegistry,
    private readonly state: StateRepository,
    private readonly now: () => number = Date.now,
  ) {}

  async candidates(requirements: RouteRequirements): Promise<RouteCandidate[]> {
    const eligible: Array<RouteCandidate & { adapter: ProviderAdapter }> = [];
    for (const adapter of this.registry.all()) {
      if (requirements.preferredProviderId && adapter.id !== requirements.preferredProviderId) continue;
      if (requirements.privacyClass === "restricted" && adapter.family !== "local") continue;
      const capabilities = await adapter.capabilities();
      if (requirements.privacyClass === "sensitive" && capabilities.sensitiveAllowed === false) continue;
      if (requirements.requiresTools && !capabilities.tools) continue;
      if (requirements.requiresVision && !capabilities.vision) continue;
      if ((requirements.minimumContextWindow ?? 0) > capabilities.contextWindow) continue;
      const health = await adapter.health();
      const persistedCooldown = this.state.cooldownUntil(adapter.id);
      const cooldownUntil = Math.max(health.cooldownUntil ?? 0, persistedCooldown ?? 0);
      if (cooldownUntil > this.now()) continue;
      // Browser health probes can briefly miss a composer while the page is
      // hydrating. An explicitly pinned provider should still be attempted
      // unless a real cooldown is active so its adapter can surface the
      // concrete browser/session error instead of being mislabeled as cooldown.
      if (!health.available && !requirements.preferredProviderId) continue;
      const models = await adapter.listModels();
      for (const model of models) {
        eligible.push({ adapter, providerId: adapter.id, modelId: model.id, family: adapter.family, score: this.state.weight(adapter.id) });
      }
    }

    return eligible
      .sort((a, b) => {
        const familyDelta = FAMILY_ORDER.indexOf(a.family) - FAMILY_ORDER.indexOf(b.family);
        if (familyDelta !== 0) return familyDelta;
        return b.score - a.score;
      })
      .map(({ adapter: _adapter, ...candidate }) => candidate);
  }

  async select(requirements: RouteRequirements): Promise<RouteCandidate> {
    const candidates = await this.candidates(requirements);
    if (!candidates[0]) throw new TokenFreeError("ROUTER_NO_ELIGIBLE_ROUTE", "No eligible Router Web route");
    const highestFamily = candidates[0].family;
    return candidates.find((candidate) => candidate.family === highestFamily)!;
  }
}
