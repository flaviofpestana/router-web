import type { ProviderRegistry } from "../providers/contracts";
import { EXTRA_WEB_MODELS, matchesWebTarget } from "../providers/web/extra-web-catalog";
import { ROUTER_WEB_MODELS } from "./models";
import type { SanitizedAuditEvent } from "./audit-log";

type CatalogModel = { id: string; providerId?: string };
const CATALOG_MODELS = ROUTER_WEB_MODELS as readonly CatalogModel[];

type CdpInspection = { pageUrls: string[]; pageTargetCount: number };
export type CdpInspector = () => Promise<CdpInspection>;

type ProviderStatus = {
  lastStatus: "unknown" | "ok" | "unavailable" | "attention";
  lastLatencyMs: number | null;
  lastRequestId: string | null;
  lastCheckedAt: string | null;
  lastErrorCode: string | null;
};

const WEB_HOSTS: Record<string, string> = {
  "chatgpt-web": "chatgpt.com",
  "claude-web": "claude.ai",
  "gemini-web": "gemini.google.com",
  "qwen-web": "chat.qwen.ai",
  "deepseek-web": "chat.deepseek.com",
  "kimi-web": "www.kimi.ai",
  "zai-web": "chat.z.ai",
  "mimo-web": "aistudio.xiaomimimo.com",
  "perplexity-web": "www.perplexity.ai",
  "grok-web": "grok.com",
  "meta-web": "www.meta.ai",
};

function statusForHttp(status: number): ProviderStatus["lastStatus"] {
  return status >= 200 && status < 300 ? "ok" : status === 401 || status === 403 ? "attention" : "unavailable";
}

function errorCode(error: unknown): string {
  const text = error instanceof Error ? error.message.toLowerCase() : "";
  if (text.includes("captcha") || text.includes("human")) return "captcha_required";
  if (text.includes("login") || text.includes("sign in") || text.includes("auth")) return "auth_required";
  if (text.includes("timeout") || text.includes("abort")) return "timeout";
  if (text.includes("cdp")) return "cdp_unavailable";
  return "unavailable";
}

function matchingTabs(urls: readonly string[], providerId: string): number {
  const extra = EXTRA_WEB_MODELS.find(model => model.id === providerId);
  const host = WEB_HOSTS[providerId];
  const target = extra ?? (host ? { host } : undefined);
  return target ? urls.filter(url => matchesWebTarget(url, target)).length : 0;
}

export class ProviderDiagnostics {
  readonly #states = new Map<string, ProviderStatus>();

  record(event: SanitizedAuditEvent): void {
    const providerId = event.finalProvider ?? CATALOG_MODELS.find((model) => model.id === event.requestedModel)?.providerId;
    if (!providerId || providerId === "router-web-shortcut") return;
    this.#states.set(providerId, {
      lastStatus: statusForHttp(event.status),
      lastLatencyMs: event.latencyMs,
      lastRequestId: event.requestId,
      lastCheckedAt: event.timestamp,
      lastErrorCode: event.status >= 200 && event.status < 300 ? "ok" : "unavailable",
    });
  }

  async snapshot(registry: ProviderRegistry, inspectCdp?: CdpInspector, deepProbe = false): Promise<Array<Record<string, unknown>>> {
    let urls: string[] = [];
    let cdpAvailable = false;
    if (inspectCdp) {
      try {
        urls = (await inspectCdp()).pageUrls;
        cdpAvailable = true;
      } catch {
        cdpAvailable = false;
      }
    }
    const knownProviders = [...new Set(CATALOG_MODELS.flatMap((model) => model.providerId ? [model.providerId] : []))];
    return Promise.all(knownProviders.map(async (providerId) => {
      const adapter = registry.get(providerId);
      let available: boolean | null = null;
      if (deepProbe && adapter) {
        try { available = (await adapter.health()).available; }
        catch { available = false; }
      }
      const state = this.#states.get(providerId) ?? {
        lastStatus: "unknown", lastLatencyMs: null, lastRequestId: null, lastCheckedAt: null, lastErrorCode: null,
      };
      const registered = Boolean(registry.get(providerId));
      return {
        id: providerId,
        providerId,
        models: CATALOG_MODELS.filter((model) => model.providerId === providerId).map((model) => model.id),
        registered: Boolean(adapter),
        probe: deepProbe ? "live" : "not_run",
        available,
        cdpTabDetected: cdpAvailable && matchingTabs(urls, providerId) > 0,
        ...state,
      };
    }));
  }

  async probe(providerId: string, registry: ProviderRegistry, inspectCdp: CdpInspector | undefined, requestId: string): Promise<{ status: number; body: Record<string, unknown>; event: SanitizedAuditEvent }> {
    const startedAt = Date.now();
    const adapter = registry.get(providerId);
    const model = CATALOG_MODELS.find((entry) => entry.providerId === providerId)?.id ?? providerId;
    const extra = EXTRA_WEB_MODELS.some(model => model.id === providerId);
    let status = 409;
    let code = "unavailable";
    if (!adapter) code = "provider_not_registered";
    // ChatGPT Web is backed by the local standalone bridge, not a dedicated
    // browser CDP tab. Keep its tab indicator in the snapshot, but probe the
    // bridge itself so diagnostics do not misreport a healthy bridge as a
    // missing tab.
    else if ((WEB_HOSTS[providerId] || extra) && providerId !== "chatgpt-web") {
      try {
        const inspection = inspectCdp ? await inspectCdp() : undefined;
        const count = inspection ? matchingTabs(inspection.pageUrls, providerId) : 0;
        if (!count) code = "cdp_tab_missing";
        else if (extra && count !== 1) code = "cdp_tab_ambiguous";
        else {
          const health = await adapter.health();
          status = health.available ? 200 : 409;
          code = health.available ? "ok" : health.unavailableReason ?? "unavailable";
        }
      } catch (error) { code = errorCode(error); }
    } else {
      try {
        const health = await adapter.health();
        status = health.available ? 200 : 409;
        code = health.available ? "ok" : "unavailable";
      } catch (error) { code = errorCode(error); }
    }
    const timestamp = new Date().toISOString();
    const event: SanitizedAuditEvent = {
      timestamp, requestId, requestedModel: model, finalProvider: status === 200 ? providerId : null,
      fallbackChain: [], tools: [], status, latencyMs: Date.now() - startedAt,
    };
    this.#states.set(providerId, {
      lastStatus: status === 200 ? "ok" : code === "captcha_required" || code === "auth_required" ? "attention" : "unavailable",
      lastLatencyMs: event.latencyMs, lastRequestId: requestId, lastCheckedAt: timestamp, lastErrorCode: code,
    });
    return { status, body: { providerId, status: status === 200 ? "ok" : "unavailable", errorCode: code }, event };
  }
}
