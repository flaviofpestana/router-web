import { browserAttentionReason, ProviderFailure, TokenFreeError } from "../../core/errors";
import type { StateRepository } from "../../storage/state";

type QueueState = { tail: Promise<void>; lastStartMs: number; failures: number };

export class WebSafetyGovernor {
  readonly #states = new Map<string, QueueState>();

  constructor(
    private readonly state: StateRepository,
    private readonly options: {
      spacingMs?: number;
      retries?: number;
      baseBackoffMs?: number;
      rateLimitCooldownMs?: number;
      circuitFailures?: number;
      now?: () => number;
      sleep?: (ms: number) => Promise<void>;
    } = {},
  ) {}

  async run<T>(providerId: string, operation: () => Promise<T>): Promise<T> {
    const now = this.options.now ?? Date.now;
    const sleep = this.options.sleep ?? ((ms: number) => Bun.sleep(ms));
    const spacingMs = this.options.spacingMs ?? 2000;
    // A lost response does not prove a web submission failed. Default to no resend.
    const retries = this.options.retries ?? 0;
    const baseBackoffMs = this.options.baseBackoffMs ?? 2000;
    const rateLimitCooldownMs = this.options.rateLimitCooldownMs ?? 30 * 60 * 1000;
    const circuitFailures = this.options.circuitFailures ?? 3;
    const persisted = this.state.cooldownUntil(providerId);
    if ((persisted ?? 0) > now()) {
      throw new TokenFreeError("WEB_GOVERNOR_COOLDOWN", `Provider ${providerId} is in cooldown`, { until: persisted });
    }

    const current = this.#states.get(providerId) ?? { tail: Promise.resolve(), lastStartMs: 0, failures: 0 };
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const previous = current.tail;
    current.tail = previous.then(() => gate);
    this.#states.set(providerId, current);
    await previous;

    try {
      if ((this.state.cooldownUntil(providerId) ?? 0) > now()) {
        throw new TokenFreeError("WEB_GOVERNOR_COOLDOWN", `Provider ${providerId} is in cooldown`);
      }
      const wait = Math.max(0, current.lastStartMs + spacingMs - now());
      if (wait > 0) await sleep(wait);
      if ((this.state.cooldownUntil(providerId) ?? 0) > now()) {
        throw new TokenFreeError("WEB_GOVERNOR_COOLDOWN", `Provider ${providerId} is in cooldown`);
      }
      current.lastStartMs = now();
      for (let attempt = 0; ; attempt += 1) {
        try {
          const result = await operation();
          current.failures = 0;
          return result;
        } catch (error) {
          if (browserAttentionReason(error)) throw error;
          current.failures += 1;
          const providerError = error instanceof ProviderFailure ? error : undefined;
          if (providerError?.rateLimited) {
            this.state.setCooldown(providerId, now() + rateLimitCooldownMs, "rate_limit");
            throw new TokenFreeError("WEB_GOVERNOR_RATE_LIMIT", providerError.message);
          }
          if (current.failures >= circuitFailures) {
            this.state.setCooldown(providerId, now() + baseBackoffMs * 4, "circuit_breaker");
          }
          if (!providerError?.transient || attempt >= retries) throw error;
          await sleep(baseBackoffMs * 2 ** attempt);
        }
      }
    } finally {
      release();
    }
  }
}
