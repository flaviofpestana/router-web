import { expect, test } from "bun:test";
import type { Page } from "playwright-core";
import { ConfigurableWebAdapter, isQwenAgePrompt, ROUTER_WEB_SITES } from "../../src/providers/web/configurable-web";

const byId = (id: string) => ROUTER_WEB_SITES.find((site) => site.id === id)!;

test("Amazônia ignores verification words inside the user's note and still blocks a browser challenge", async () => {
  const adapter = new ConfigurableWebAdapter(byId("amazonia-web"), { cdpUrl: "http://127.0.0.1:9223" });
  let challengeWidget = false;
  let interfaceText = "";
  const page = {
    locator: (selector: string) => ({
      filter: () => ({ count: async () => Number(challengeWidget && selector.includes("iframe")) }),
      evaluate: async (_inspect: unknown, excluded: string[]) => {
        expect(excluded).toContain("main div.self-end > div.prose");
        return interfaceText;
      },
    }),
  } as unknown as Page;
  const inspect = adapter as unknown as {
    hasBrowserVerification(page: Page, body: string): Promise<boolean>;
  };
  expect(await inspect.hasBrowserVerification(page, "Pare diante de CAPTCHA.")).toBe(false);
  interfaceText = "Verify that you are human";
  expect(await inspect.hasBrowserVerification(page, "Verify that you are human")).toBe(true);
  interfaceText = "";
  challengeWidget = true;
  expect(await inspect.hasBrowserVerification(page, "")).toBe(true);
});

test("Maritaca reads the completed answer outside its activity and action rows", () => {
  const site = byId("maritaca-web");
  expect(site.responseSelectors?.[0]).toBe('.paced-stream:has(+ [data-testid="assistant-actions"])');
  expect(site.userTurnSelectors?.[0]).toBe('[data-testid="user-message-row"]');
});

test("Poe separates the assistant markdown from the right-side user bubble", () => {
  const site = byId("poe-web");
  expect(site.responseSelectors?.[0]).toBe('[data-complete="true"] [class*="Message_leftSideMessageBubble__"] [class*="Markdown_markdownContainer__"]');
  expect(site.userTurnSelectors?.[0]).toBe('[class*="Message_rightSideMessageBubble__"]');
});

test("Mistral extracts the assistant's text part independently of message controls", () => {
  expect(byId("mistral-web").responseSelectors?.[0])
    .toBe('[data-message-author-role="assistant"] [data-testid="text-message-part"]');
});

test("Copilot recognizes the same account control in its compact sidebar", () => {
  expect(byId("copilot-web").accountSelector)
    .toContain('[data-testid="nav-footer-cta"] div.R09Rd0JW[role="button"][aria-label]:not([aria-label=""])');
});

test("Copilot reads its markdown reply rather than the conversation shell", () => {
  expect(byId("copilot-web").responseSelectors?.[0])
    .toBe('[data-testid="markdown-reply"][data-message-type="Chat"]');
  expect(byId("copilot-web").userTurnSelectors?.[0]).toBe('[data-testid="chatQuestion"]');
});

test("Copilot waits for the composer to enable Send and clicks once", async () => {
  const adapter = new ConfigurableWebAdapter(byId("copilot-web"), { cdpUrl: "http://127.0.0.1:9223" });
  let checks = 0;
  let clicks = 0;
  const button = {
    isVisible: async () => true,
    isEnabled: async () => ++checks > 1,
    click: async () => { clicks++; },
  };
  const page = {
    locator: (selector: string) => ({
      count: async () => Number(selector === 'button[aria-label="Enviar" i]'),
      nth: () => button,
    }),
    waitForTimeout: async () => {},
  } as unknown as Page;
  const submit = adapter as unknown as { submitWithButton(page: Page): Promise<boolean> };
  expect(await submit.submitWithButton(page)).toBe(true);
  expect(clicks).toBe(1);
});

test.each([
  ["maritaca-web", "form textarea#input-text-field", 'form:has(textarea#input-text-field) button[aria-label="send" i]', 'button[aria-label="Minha conta" i]'],
  ["poe-web", 'textarea[class*="GrowingTextArea_textArea__"]', 'button[aria-label="Enviar mensagem" i]', 'a[href="/settings"][aria-label]'],
  ["copilot-web", '[contenteditable="true"][role="textbox"]', 'button[aria-label="Enviar" i]', '[role="button"][aria-label$=" Conta pessoal" i]'],
  ["mistral-web", 'form .ProseMirror[contenteditable="true"]', 'form:has(.ProseMirror[contenteditable="true"]) button[type="submit"]', 'aside button[data-menu-trigger][aria-label$=" da conta" i]'],
])("%s uses controls observed in the authenticated browser", (id, input, submit, account) => {
  const site = byId(id);
  expect(site.existingTabOnly).toBe(true);
  expect(site.inputSelectors).toContain(input);
  expect(site.submitSelectors).toContain(submit);
  expect(site.accountSelector).toContain(account);
});

test("existing-tab-only provider waits for the selected tab to hydrate without opening a page", async () => {
  const site = byId("amazonia-web");
  const adapter = new ConfigurableWebAdapter(site, { cdpUrl: "http://127.0.0.1:9223" });
  const page = { url: () => site.startUrl, isClosed: () => false };
  let reads = 0;
  const lease = adapter as unknown as {
    browser: unknown;
    context: unknown;
    getPage(fresh: boolean): Promise<unknown>;
  };
  lease.browser = { isConnected: () => true };
  lease.context = { pages: () => ++reads < 2 ? [] : [page] };
  expect(await lease.getPage(false)).toBe(page);
});

test("Amazônia selects assistant content separately from the user's prose bubble", () => {
  const site = byId("amazonia-web");
  expect(site.responseSelectors?.[0]).toBe("main div.flex.gap-2 > div.prose:has(> div.flex.items-center.gap-4 button[data-variant])");
  expect(site.userTurnSelectors?.[0]).toBe("main div.self-end > div.prose");
});

test("Amazônia returns the answer without the assistant bubble's action footer", async () => {
  const adapter = new ConfigurableWebAdapter(byId("amazonia-web"), { cdpUrl: "http://127.0.0.1:9223" });
  const footer = "Sample action labels";
  const page = {
    locator: () => ({
      count: async () => 1,
      last: () => ({
        innerText: async () => `OK\n\n${footer}`,
        evaluate: async (inspect: (element: unknown, selector: string) => string, selector: string) =>
          inspect({ innerText: `OK\n\n${footer}`, querySelector: () => ({ innerText: footer }) }, selector),
      }),
    }),
  } as unknown as Page;
  const inspect = adapter as unknown as {
    responseSnapshot(page: Page): Promise<{ count: number; text: string }>;
  };
  expect(await inspect.responseSnapshot(page)).toEqual({ count: 1, text: "OK" });
});

test("Amazônia recognizes its signed-in header and message form", async () => {
  const site = byId("amazonia-web");
  const adapter = new ConfigurableWebAdapter(site, { cdpUrl: "http://127.0.0.1:9223" });
  const account = 'header button[aria-haspopup="menu"]:has(> div > span[title]):has(> p)';
  let accountVisible = true;
  const inputSelector = "form textarea#message";
  let interactive = true;
  const input = { isVisible: async () => true, isEditable: async () => true, evaluate: async () => interactive };
  const page = {
    url: () => site.startUrl,
    locator: (selector: string) => ({
      filter: () => ({ count: async () => Number(selector === account && accountVisible) }),
      count: async () => Number(selector === inputSelector),
      nth: () => input,
    }),
  } as unknown as Page;
  const inspect = adapter as unknown as {
    existingTabHealth(page: Page): Promise<{ available: boolean; unavailableReason?: string }>;
  };
  expect(await inspect.existingTabHealth(page)).toEqual({ available: true });
  expect(site.submitSelectors?.[0]).toBe('form:has(textarea#message) button[type="submit"]');
  interactive = false;
  expect(await inspect.existingTabHealth(page)).toEqual({ available: false, unavailableReason: "composer_blocked" });
  accountVisible = false;
  expect(await inspect.existingTabHealth(page)).toEqual({ available: false, unavailableReason: "auth_unconfirmed" });
});

test("Z.ai's collapsed user-message control is never returned as the assistant answer", () => {
  const prompt = "Oi! Responda com uma saudação curta.";
  const userOnly = `${prompt}\nShow full message`;
  expect(byId("zai-web").parseBodyText(userOnly, prompt)).toBe("");
  expect(byId("zai-web").parseBodyText(`${userOnly}\nOi! Tudo bem?`, prompt)).toBe("Oi! Tudo bem?");
});

test("MiMo's stale-client notice is classified as browser attention", () => {
  expect(byId("mimo-web").attentionPatterns?.some(pattern => pattern.test(
    "MiMo Studio updated. Refresh your page for better performance!",
  ))).toBe(true);
  expect(byId("mimo-web").attentionUrlPatterns?.some(pattern => pattern.test(
    "https://account.xiaomi.com/fe/service/login/password",
  ))).toBe(true);
});

test("Kimi capacity warnings are availability failures rather than assistant answers", () => {
  for (const warning of ["Muitas pessoas estão conversando com o Kimi agora. Assine para ter acesso prioritário dedicado.", "Too many people are chatting with Kimi right now"]) {
    expect(byId("kimi-web").attentionPatterns?.some(pattern => pattern.test(warning))).toBe(true);
  }
});

test("Kimi preserves multi-paragraph assistant answers", () => {
  const prompt = "Explique em dois parágrafos";
  const body = `${prompt}\n\nPrimeiro parágrafo.\n\nSegundo parágrafo.\nPergunte qualquer coisa`;
  expect(byId("kimi-web").parseBodyText(body, prompt)).toBe("Primeiro parágrafo.\nSegundo parágrafo.");
  expect(byId("kimi-web").sanitizeResponse?.("Primeiro parágrafo.\n\nSegundo parágrafo.")).toBe("Primeiro parágrafo.\nSegundo parágrafo.");
});

test("Z.ai model-picker labels cannot complete an empty response", () => {
  const prompt = "Explique o resultado";
  expect(byId("zai-web").parseBodyText(`${prompt}\nThought Process\nGLM-5.2`, prompt)).toBe("");
  expect(byId("zai-web").sanitizeResponse!("GLM-5.2")).toBe("");
  expect(byId("zai-web").sanitizeResponse!("Thinking...")).toBe("");
  expect(byId("zai-web").sanitizeResponse!("Thinking…")).toBe("");
});

test("Grok recognizes its current localized composer and English placeholder variants", () => {
  const selectors = byId("grok-web").inputSelectors;
  expect(selectors).toContain('div[contenteditable="true"][role="textbox"][aria-label="Enviar mensagem para Grok"]');
  expect(selectors).toContain('div[contenteditable="true"][role="textbox"][placeholder*="Ask, create images, or build anything"]');
  expect(selectors).toContain('textarea[placeholder*="Ask, create images, or build anything"]');
  expect(selectors).toContain('div[contenteditable="true"][role="combobox"][aria-label="Pergunte ao Grok qualquer coisa"]');
});

test("Kimi prefers the composer send control over Enter for short turns", () => {
  expect(byId("kimi-web").submitSelectors?.[0]).toBe(".send-button-container:has(svg.send-icon)");
});

test("Kimi recognizes the visible phone login gate as session attention", () => {
  expect(byId("kimi-web").sessionAttentionSelector).toBe('.login-desktop-oversea [data-testid="login-send-code"]');
});

test("Qwen has a site-specific Send button instead of relying on Enter preferences", () => {
  expect(byId("qwen-web").submitSelectors).toContain("button.send-button");
});

test("Qwen age gate recognition includes the date-of-birth wording shown after an idle session", () => {
  expect(isQwenAgePrompt("Please select your date of birth to continue.")).toBe(true);
  expect(isQwenAgePrompt("Please select the birth year to continue.")).toBe(true);
  expect(isQwenAgePrompt("A resposta do Qwen está pronta.")).toBe(false);
});

test("Qwen keeps the explicitly authorized age-confirmation preparation", () => {
  expect(byId("qwen-web").attentionPatterns?.some((pattern) => pattern.test("Confirme sua idade"))).toBe(true);
  expect(typeof byId("qwen-web").preparePage).toBe("function");
});

test("MiMo extracts the full response rather than just its final markdown paragraph", async () => {
  const full = "Hostname: PC-ATENDIMENTO\n\nExplanation of hostname\n\nVerification tag: RW-TEST";
  const page = { locator: (selector: string) => ({
    count: async () => selector === ".markdown-blocks" ? 1 : selector === '[class*="markdown"]' ? 5 : 0,
    last: () => ({ innerText: async () => selector === ".markdown-blocks" ? full : "Verification tag: RW-TEST" }),
  }) };
  const adapter = new ConfigurableWebAdapter(byId("mimo-web"), { cdpUrl: "http://127.0.0.1:9223" });
  const snapshot = await (adapter as unknown as { responseSnapshot(page: unknown): Promise<{ text: string }> }).responseSnapshot(page);
  expect(snapshot.text).toBe(full);
});

test("Grok does not return its isolated product heading as an assistant response", () => {
  const prompt = "Explique de forma breve";
  expect(byId("grok-web").parseBodyText(`${prompt}\nGrok`, prompt)).toBe("");
  expect(byId("grok-web").sanitizeResponse?.("Grok\nResposta real")).toBe("Resposta real");
});

test("MiMo waits past Working and OpenClaw status text before accepting output", () => {
  const prompt = "Responda de forma breve";
  expect(byId("mimo-web").parseBodyText(`${prompt}\nWorking\n🦀 OpenClaw`, prompt)).toBe("");
  expect(byId("mimo-web").sanitizeResponse?.("Working\n🦀 OpenClaw\nResposta final")).toBe("Resposta final");
});

test("Meta removes A/B choice controls and retains only its first answer", () => {
  const prompt = "Explique de forma breve";
  const body = `${prompt}\nQual resposta você prefere?\nResposta 1\nPrimeira resposta válida\nResposta 2\nSegunda resposta\nPular\nPrefiro esta resposta`;
  expect(byId("meta-web").parseBodyText(body, prompt)).toBe("Primeira resposta válida");
  expect(byId("meta-web").sanitizeResponse?.("Resposta 1\nPrimeira resposta válida\nResposta 2\nSegunda resposta\nPular")).toBe("Primeira resposta válida");
});

test("Kimi uses deterministic user-turn acknowledgement selectors", () => {
  expect(byId("kimi-web").userTurnSelectors).toContain('[data-message-author-role="user"]');
});

test("Meta and MiMo UI process labels do not leak into assistant answers", () => {
  expect(byId("meta-web").sanitizeResponse!("Mostrar raciocínio\n\nOi! Tudo bem?")).toBe("Oi! Tudo bem?");
  expect(byId("mimo-web").sanitizeResponse!("View process\nOi! Tudo bem?")).toBe("Oi! Tudo bem?");
});

test("configured providers expose distinct pinned ids and hosts", () => {
  expect(ROUTER_WEB_SITES.map((site) => site.id)).toEqual([
    "qwen-web", "deepseek-web", "kimi-web", "zai-web", "mimo-web", "perplexity-web", "grok-web", "meta-web",
    "amazonia-web", "maritaca-web", "poe-web", "copilot-web", "mistral-web",
  ]);
  expect(new Set(ROUTER_WEB_SITES.map((site) => site.host)).size).toBe(13);
  expect(byId("grok-web").responseSelectors).toContain('[data-testid="assistant-message"]');
  expect(byId("grok-web").attentionPatterns?.some((pattern) => pattern.test("Alta procura"))).toBe(true);
  expect(byId("grok-web").attentionPatterns?.some((pattern) => pattern.test("Grok não conseguiu concluir a resposta."))).toBe(true);
  expect(byId("zai-web").submitSelectors).toContain('button[type="submit"]');
  expect(byId("meta-web").submitSelectors).toContain('[data-testid="composer-send-button"]');
});

test("browser text fallbacks isolate marker answers", () => {
  const q = "Responda exatamente: ROUTER_WEB_QWEN_OK";
  expect(byId("qwen-web").parseBodyText(`${q}\n\nPensamento concluído\nROUTER_WEB_QWEN_OK\nAutomático\nO conteúdo gerado por IA`, q)).toBe("ROUTER_WEB_QWEN_OK");
  const d = "Responda exatamente: ROUTER_WEB_DEEPSEEK_OK";
  expect(byId("deepseek-web").parseBodyText(`${d}\n\nROUTER_WEB_DEEPSEEK_OK\n\nInstantâneo, Especialista e Visão`, d)).toBe("ROUTER_WEB_DEEPSEEK_OK");
  const z = "Responda exatamente: ROUTER_WEB_ZAI_OK";
  expect(byId("zai-web").parseBodyText(`${z}\nThought Process\nROUTER_WEB_ZAI_OK\nDeep Think\nMax`, z)).toBe("ROUTER_WEB_ZAI_OK");
  const m = "Responda exatamente: ROUTER_WEB_MIMO_OK";
  expect(byId("mimo-web").parseBodyText(`${m}\nMiMo-V2.6-Pro\nFinished thinking\nThought for 1.4 seconds\nROUTER_WEB_MIMO_OK\nTranslate\nQuestion Answering`, m)).toBe("ROUTER_WEB_MIMO_OK");
  const p = "Responda exatamente: ROUTER_WEB_PERPLEXITY_OK";
  expect(byId("perplexity-web").parseBodyText(`${p}\nROUTER_WEB_PERPLEXITY_OK`, p)).toBe("ROUTER_WEB_PERPLEXITY_OK");
  const grok = "Responda exatamente: ROUTER_WEB_GROK_OK";
  expect(byId("grok-web").parseBodyText(`${grok}\nROUTER_WEB_GROK_OK`, grok)).toBe("ROUTER_WEB_GROK_OK");
  const meta = "Responda exatamente: ROUTER_WEB_META_OK";
  expect(byId("meta-web").parseBodyText(`${meta}\nROUTER_WEB_META_OK`, meta)).toBe("ROUTER_WEB_META_OK");
});

test("Grok never sends a second turn when generation expires after an acknowledged submission", async () => {
  const adapter = new ConfigurableWebAdapter(
    { ...byId("grok-web"), existingTabOnly: true },
    { cdpUrl: "http://127.0.0.1:9223" },
  );
  let submits = 0;
  let clock = 1_000;
  const now = Date.now;
  const body = { innerText: async () => "" };
  const page = {
    url: () => "https://grok.com/",
    locator: () => body,
    waitForTimeout: async () => { clock += 1_000_000; },
  } as unknown as Page;
  Object.assign(adapter, {
    getPage: async () => page,
    disconnect: async () => {},
    assertExistingTabReady: async () => {},
    assertSessionReady: async () => {},
    hasBrowserVerification: async () => false,
    findInput: async () => ({}),
    waitForInput: async () => ({}),
    fillPrompt: async () => ({}),
    responseSnapshot: async () => ({ count: 0, text: "" }),
    userTurnCount: async () => 0,
    submitWithButton: async () => { submits++; return true; },
    waitForPromptSubmission: async () => true,
    isStreaming: async () => true,
  });
  Date.now = () => clock;
  try {
    await expect(adapter.run({ input: "Oi" }, {
      taskId: "one", turnId: "one", agentId: "test", privacyClass: "normal",
    })).rejects.toMatchObject({
      code: "PROVIDER_POST_DISPATCH_AMBIGUITY",
      details: { providerId: "grok-web", phase: "response_wait", responseTimeoutMs: 120_000 },
    });
    expect(submits).toBe(1);
  } finally {
    Date.now = now;
  }
});
