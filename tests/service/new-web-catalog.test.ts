import { expect, test } from "bun:test";
import { ROUTER_WEB_SITES } from "../../src/providers/web/configurable-web";
import { ProviderRegistry } from "../../src/providers/contracts";
import { ProviderDiagnostics } from "../../src/service/provider-diagnostics";
import { isKnownModel, modelListResponse } from "../../src/service/models";
import { FakeProvider } from "../helpers/fake-provider";

const routes = [
  ["amazonia-web", "https://plataforma.amazoniaia.com.br/"],
  ["maritaca-web", "https://chat.maritaca.ai/"],
  ["poe-web", "https://poe.com/"],
  ["copilot-web", "https://copilot.com/"],
  ["copilot-web", "https://www.copilot.com/"],
  ["mistral-web", "https://chat.mistral.ai/work"],
] as const;

test("catalog publishes the new models and removes retired providers from routes and diagnostics", async () => {
  const ids = new Set(ROUTER_WEB_SITES.map(site => site.id));
  const models = modelListResponse(ids).data.map(m => m.id);
  const retired = ["groq-web", "phind-web", "huggingchat-web", "you-web"];
  for (const id of retired) {
    expect(isKnownModel(id)).toBe(false);
    expect(ids.has(id)).toBe(false);
    expect(models).not.toContain(id);
  }
  expect(models).toContain("auto");
  for (const [id] of routes) expect(models).toContain(id);
  const items = await new ProviderDiagnostics().snapshot(new ProviderRegistry());
  expect(items.some(x => retired.includes(x.id as string))).toBe(false);
});

test.each(routes)("probe for %s accepts the exact tab and rejects a spoofed host", async (id, url) => {
  const diagnostics = new ProviderDiagnostics();
  const registry = new ProviderRegistry();
  registry.register(new FakeProvider(id, "web"));
  const probe = (tab: string) => diagnostics.probe(id, registry, async () => ({
    pageUrls: [tab], pageTargetCount: 1,
  }), "synthetic-probe");
  expect((await probe(url)).status).toBe(200);
  expect((await probe(url.replace(new URL(url).hostname, new URL(url).hostname + ".example.test"))).body.errorCode).toBe("cdp_tab_missing");
  if (id === "copilot-web") {
    expect((await probe("https://copilot.microsoft.com/")).body.errorCode).toBe("cdp_tab_missing");
    expect((await probe("http://copilot.com/")).body.errorCode).toBe("cdp_tab_missing");
  }
});

test("new Web probes do not open or inspect an ambiguous tab and report authentication state", async () => {
  const diagnostics = new ProviderDiagnostics();
  const registry = new ProviderRegistry();
  const adapter = new FakeProvider("copilot-web", "web", "copilot-web");
  let inspections = 0;
  adapter.health = async () => {
    inspections++;
    return { available: false, unavailableReason: "auth_unconfirmed" };
  };
  registry.register(adapter);
  const probe = (pageUrls: string[]) => diagnostics.probe("copilot-web", registry, async () => ({
    pageUrls, pageTargetCount: pageUrls.length,
  }), "synthetic-probe");
  expect((await probe([])).body.errorCode).toBe("cdp_tab_missing");
  expect((await probe(["https://copilot.com/", "https://www.copilot.com/"])).body.errorCode).toBe("cdp_tab_ambiguous");
  expect(inspections).toBe(0);
  expect((await probe(["https://copilot.com/"])).body.errorCode).toBe("auth_unconfirmed");
  expect(inspections).toBe(1);
});
