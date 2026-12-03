import type { RouteFamily } from "../core/types";
import { assertSecretFree, TokenFreeDb } from "./db";

export class StateRepository {
  constructor(private readonly store: TokenFreeDb) {}

  setCooldown(providerId: string, untilMs: number, reason: string): void {
    this.store.db.query(`
      INSERT INTO cooldowns(provider_id, until_ms, reason, updated_at)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(provider_id) DO UPDATE SET until_ms=excluded.until_ms, reason=excluded.reason, updated_at=excluded.updated_at
    `).run(providerId, untilMs, reason, Date.now());
  }

  cooldownUntil(providerId: string): number | undefined {
    const row = this.store.db.query("SELECT until_ms FROM cooldowns WHERE provider_id = ?").get(providerId) as { until_ms: number } | null;
    return row?.until_ms;
  }

  weight(providerId: string): number {
    const row = this.store.db.query("SELECT score FROM learning_weights WHERE provider_id = ?").get(providerId) as { score: number } | null;
    return row?.score ?? 0.5;
  }

  observe(providerId: string, modelId: string, family: RouteFamily, agentId: string, success: boolean, latencyMs?: number): void {
    const current = this.store.db.query("SELECT score, samples FROM learning_weights WHERE provider_id = ?").get(providerId) as { score: number; samples: number } | null;
    const alpha = 0.2;
    const signal = success ? 1 : 0;
    const nextScore = Math.min(0.95, Math.max(0.05, current ? current.score * (1 - alpha) + signal * alpha : 0.5 * (1 - alpha) + signal * alpha));
    const samples = (current?.samples ?? 0) + 1;
    const now = Date.now();
    this.store.db.query(`
      INSERT INTO learning_weights(provider_id, score, samples, updated_at)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(provider_id) DO UPDATE SET score=excluded.score, samples=excluded.samples, updated_at=excluded.updated_at
    `).run(providerId, nextScore, samples, now);
    this.store.db.query(`
      INSERT INTO route_observations(provider_id, model_id, family, agent_id, success, latency_ms, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(providerId, modelId, family, agentId, success ? 1 : 0, latencyMs ?? null, now);
  }

  persistDecision(value: {
    taskId: string;
    turnId: string;
    providerId: string;
    modelId: string;
    family: RouteFamily;
    audit: unknown;
  }): void {
    assertSecretFree(value.audit);
    this.store.db.query(`
      INSERT INTO route_decisions(task_id, turn_id, selected_provider_id, selected_model_id, family, audit_json, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(value.taskId, value.turnId, value.providerId, value.modelId, value.family, JSON.stringify(value.audit), Date.now());
  }
}
