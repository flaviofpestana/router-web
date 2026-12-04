import { browserAttentionReason, ProviderFailure, TokenFreeError } from "./errors";
import { withoutImageBlocks } from "./media-input";
import type { ProviderExecutionContext, ProviderRequest, ProviderResult, RouteRequirements } from "./types";
import type { AdaptiveRouter } from "./router";
import type { ProviderRegistry } from "../providers/contracts";
import type { StateRepository } from "../storage/state";
import type { WebSafetyGovernor } from "../providers/web/governor";

export class TokenFreeEngine {
  constructor(
    private readonly router: AdaptiveRouter,
    private readonly registry: ProviderRegistry,
    private readonly state: StateRepository,
    private readonly governor: WebSafetyGovernor,
  ) {}

  async run(
    request: ProviderRequest,
    context: ProviderExecutionContext,
    requirements: RouteRequirements,
  ): Promise<{ result: ProviderResult; providerId: string; modelId: string; fallbackChain: string[] }> {
    const candidates = await this.router.candidates(requirements);
    if (candidates.length === 0 && requirements.preferredProviderId) {
      const adapter = this.registry.get(requirements.preferredProviderId);
      const capabilities = adapter ? await adapter.capabilities() : undefined;
      const incompatible = !adapter
        || (requirements.privacyClass === "restricted" && adapter.family !== "local")
        || (requirements.privacyClass === "sensitive" && capabilities?.sensitiveAllowed === false)
        || (requirements.requiresTools === true && capabilities?.tools !== true)
        || (requirements.requiresVision === true && capabilities?.vision !== true)
        || (requirements.minimumContextWindow ?? 0) > (capabilities?.contextWindow ?? 0);
      if (incompatible) {
        throw new TokenFreeError(
          "ROUTER_SELECTED_ROUTE_INCOMPATIBLE",
          `Selected Router Web provider ${requirements.preferredProviderId} cannot satisfy this request`,
          {
            providerId: requirements.preferredProviderId,
            requiresTools: requirements.requiresTools === true,
            requiresVision: requirements.requiresVision === true,
            minimumContextWindow: requirements.minimumContextWindow,
          },
        );
      }
      throw new TokenFreeError(
        "ROUTER_NO_ELIGIBLE_ROUTE",
        `Selected Router Web provider ${requirements.preferredProviderId} is cooling down; choose another model or wait`,
        { providerId: requirements.preferredProviderId },
      );
    }
    if (candidates.length === 0) throw new TokenFreeError("ROUTER_NO_ELIGIBLE_ROUTE", "No eligible Router Web route");
    const failures: Array<{ providerId: string; message: string; error: unknown }> = [];

    for (const candidate of candidates) {
      const adapter = this.registry.get(candidate.providerId);
      if (!adapter) continue;
      const started = Date.now();
      try {
        const media = (await adapter.capabilities()).vision
          ? { input: request.input, omitted: 0 }
          : withoutImageBlocks(request.input);
        const run = () => adapter.run({ ...request, input: media.input, model: candidate.modelId }, context);
        const response = candidate.family === "web" ? await this.governor.run(candidate.providerId, run) : await run();
        const result = media.omitted
          ? { ...response, metadata: { ...response.metadata, ignored_image_blocks: media.omitted } }
          : response;
        this.state.observe(candidate.providerId, candidate.modelId, candidate.family, context.agentId, true, Date.now() - started);
        this.state.persistDecision({
          taskId: context.taskId,
          turnId: context.turnId,
          providerId: candidate.providerId,
          modelId: candidate.modelId,
          family: candidate.family,
          audit: {
            familyPriority: "web>api>local",
            privacyClass: context.privacyClass,
            considered: candidates.map(({ providerId, modelId, family, score }) => ({ providerId, modelId, family, score })),
          },
        });
        return { result, providerId: candidate.providerId, modelId: candidate.modelId, fallbackChain: failures.map((failure) => failure.providerId) };
      } catch (error) {
        const latencyMs = Date.now() - started;
        this.state.observe(candidate.providerId, candidate.modelId, candidate.family, context.agentId, false, latencyMs);
        const message = error instanceof Error ? error.message : String(error);
        const errorCode = error instanceof TokenFreeError ? error.code : error instanceof ProviderFailure ? "PROVIDER_FAILURE" : "UNKNOWN_FAILURE";
        const attention = browserAttentionReason(error);
        const stage = attention ? "browser_attention"
          : error instanceof ProviderFailure && message.startsWith("Local tool planner ") ? "tool_planner"
          : "provider";
        console.warn(`[router-web] provider failure provider=${candidate.providerId} model=${candidate.modelId} latencyMs=${latencyMs} code=${errorCode} stage=${stage} requiresTools=${requirements.requiresTools === true}`);
        if (attention && requirements.preferredProviderId) {
          throw new TokenFreeError(
            "PROVIDER_BROWSER_ATTENTION_REQUIRED",
            "The selected Web provider requires attention in the dedicated browser.",
            { providerId: candidate.providerId, reason: attention },
          );
        }
        failures.push({ providerId: candidate.providerId, message, error });
        // A submitted Web turn may already have executed tools. Trying another
        // route would replay it; preserve the ambiguity for the caller to reconcile.
        if (error instanceof TokenFreeError && error.code === "PROVIDER_POST_DISPATCH_AMBIGUITY") {
          throw error;
        }
      }
    }
    const visibleFailures = failures.map(({ providerId, message }) => ({ providerId, message }));
    const soleFailure = failures.length === 1 ? failures[0]?.error : undefined;
    if (soleFailure instanceof TokenFreeError && soleFailure.code === "PROVIDER_POST_DISPATCH_AMBIGUITY") {
      throw soleFailure;
    }
    if (soleFailure instanceof ProviderFailure && looksLikeContextOverflow(soleFailure.message)) {
      throw new TokenFreeError(
        "PROVIDER_CONTEXT_OVERFLOW",
        soleFailure.message,
        { failures: visibleFailures },
      );
    }
    throw new TokenFreeError("ROUTER_ALL_ROUTES_FAILED", "All eligible Router Web routes failed", { failures: visibleFailures });
  }
}

function looksLikeContextOverflow(message: string): boolean {
  return /(?:context(?:\s+window|\s+length)?.*\b(?:exceed|overflow|limit|maximum)|\bexceed\w*\b.*context(?:\s+window|\s+length)|prompt.*too\s+(?:large|long)|maximum\s+context\s+length)/i.test(message);
}
