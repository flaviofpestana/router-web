import { chromium, type Browser, type BrowserContext, type Locator, type Page } from "playwright-core";
import { ProviderFailure, TokenFreeError } from "../../core/errors";
import type {
  ModelDescriptor,
  ProviderCapabilities,
  ProviderExecutionContext,
  ProviderHealth,
  ProviderRequest,
  ProviderResult,
} from "../../core/types";
import type { ProviderAdapter } from "../contracts";
import {
  browserResponseTimeoutMs,
  browserToolContinuationTimeoutMs,
  composerHasCompletePrompt,
  isFreshBrowserResponse,
  type BrowserResponseSnapshot,
} from "./browser-turn";
import { HostToolPlanner } from "./host-tool-planner";
import {
  activeWebToolResultText,
  buildWebProviderPrompt,
  requestDemandsExactExternalResult,
  shouldReturnExactExternalResult,
  webToolSynthesisInput,
} from "./tool-bridge";
import { waitForExistingCdpPage, withCdpLease } from "./cdp-lease";
import { inspectDedicatedCdpEndpoint } from "./cdp-endpoint";
import { EXTRA_WEB_MODELS, matchesWebTarget, type WebTarget } from "./extra-web-catalog";

export type BrowserTextParser = (bodyText: string, prompt: string) => string;

export type ConfigurableWebSite = WebTarget & {
  id: string;
  model: string;
  existingTabOnly?: boolean;
  startUrl: string;
  contextWindow: number;
  inputSelectors: string[];
  submitSelectors?: string[];
  submitWaitMs?: number;
  accountSelector?: string;
  sessionAttentionSelector?: string;
  responseSelectors?: string[];
  responseFooterSelector?: string;
  userTurnSelectors?: string[];
  stopSelectors?: string[];
  parseBodyText: BrowserTextParser;
  sanitizeResponse?: (text: string) => string;
  attentionPatterns?: RegExp[];
  attentionUrlPatterns?: RegExp[];
  preparePage?: (page: Page) => Promise<void>;
};

export function isQwenAgePrompt(text: string): boolean {
  return /confirme sua idade|confirm your age|ano de nascimento|birth year|year of birth|date of birth|birthdate/i.test(text);
}

async function confirmQwenAgeIfPresent(page: Page): Promise<void> {
  let body = await page.locator("body").innerText().catch(() => "");
  if (!isQwenAgePrompt(body)) {
    await page.locator('.age-confirmation-modal').waitFor({ state: "visible", timeout: 1_500 }).catch(() => undefined);
    body = await page.locator("body").innerText().catch(() => "");
  }
  if (!isQwenAgePrompt(body)) return;

  let selected = false;
  const selects = page.locator("select");
  for (let index = 0, count = await selects.count().catch(() => 0); index < count; index += 1) {
    const select = selects.nth(index);
    if (!await select.isVisible().catch(() => false)) continue;
    const options = await select.locator("option").allTextContents().catch(() => []);
    if (!options.some((text) => text.trim() === "1988")) continue;
    await select.selectOption({ label: "1988" }).catch(async () => {
      await select.selectOption("1988");
    });
    selected = true;
    break;
  }

  if (!selected) {
    // Qwen's current age picker is a custom dropdown without combobox/option
    // roles. Its year entries use menuitem; retain native/ARIA variants too.
    const combos = page.locator('[role="combobox"], .age-confirmation-modal .qwen-chat-v2-dropdown-menu-trigger');
    for (let index = 0, count = await combos.count().catch(() => 0); index < count; index += 1) {
      const combo = combos.nth(index);
      if (!await combo.isVisible().catch(() => false)) continue;
      const yearOption = page.locator('[role="option"], [role="menuitem"], [data-value="1988"], li')
        .filter({ hasText: /^1988$/ }).last();
      if (!await yearOption.isVisible().catch(() => false)) {
        await combo.click({ timeout: 5_000 }).catch(() => undefined);
      }
      let option = page.getByRole("option", { name: "1988", exact: true }).last();
      if (!await option.isVisible().catch(() => false)) {
        option = page.locator('[role="option"], [role="menuitem"], [data-value="1988"], li')
          .filter({ hasText: /^1988$/ })
          .last();
      }
      await option.waitFor({ state: "visible", timeout: 3_000 }).catch(() => undefined);
      if (!await option.isVisible().catch(() => false)) continue;
      await option.click({ timeout: 5_000 });
      selected = true;
      break;
    }
  }

  if (!selected) return;
  const confirm = page.getByRole("button", { name: /^(Confirmar|Confirm|Continuar|Continue)$/i }).last();
  if (await confirm.isVisible().catch(() => false)) {
    await confirm.click({ timeout: 5_000 });
    await page.locator('.age-confirmation-modal').waitFor({ state: "hidden", timeout: 8_000 });
  }
}

async function dismissKimiCapacityNoticeIfPresent(page: Page): Promise<void> {
  const body = await page.locator("body").innerText().catch(() => "");
  if (!/muitas pessoas est[aã]o conversando com o Kimi|too many people are chatting with Kimi|Kimi is (?:at capacity|busy)/i.test(body)) return;

  const dismiss = page.locator('[data-testid="confirm-dialog-cancel"]')
    .filter({ hasText: /Entendi|Got it|OK/i })
    .last();
  if (await dismiss.isVisible().catch(() => false)) {
    await dismiss.click({ timeout: 5_000 });
    await dismiss.waitFor({ state: "hidden", timeout: 5_000 }).catch(() => undefined);
    return;
  }

  const fallback = page.getByRole("button", { name: /Entendi|Got it|OK/i }).last();
  if (await fallback.isVisible().catch(() => false)) {
    await fallback.click({ timeout: 5_000 });
    await fallback.waitFor({ state: "hidden", timeout: 5_000 }).catch(() => undefined);
  }
}

async function dismissZaiTourIfPresent(page: Page): Promise<void> {
  const close = page.locator('.driver-popover .driver-popover-close-btn');
  if (!await close.isVisible().catch(() => false)) return;
  await close.click({ timeout: 5_000 });
  await page.locator('.driver-overlay').waitFor({ state: "hidden", timeout: 5_000 });
}

async function dismissCommonTransientOverlay(page: Page): Promise<void> {
  await page.keyboard.press("Escape").catch(() => undefined);
  const labels = [
    /^(Close|Fechar)$/i,
    /^(Dismiss|Dispensar)$/i,
    /^(Not now|Agora n[aã]o)$/i,
    /^(Later|Mais tarde)$/i,
    /^(Maybe later|Talvez mais tarde)$/i,
  ];
  for (const label of labels) {
    const buttons = page.getByRole("button", { name: label });
    const count = await buttons.count().catch(() => 0);
    for (let index = count - 1; index >= 0; index -= 1) {
      const button = buttons.nth(index);
      if (!await button.isVisible().catch(() => false)) continue;
      await button.click({ timeout: 2_000 }).catch(() => undefined);
      await page.waitForTimeout(100);
    }
  }
}

async function acceptCommonTermsAndCookies(page: Page): Promise<void> {
  const labels = [/^(Accept|Accept all|Accept All|Aceitar|Aceitar tudo)$/i, /^(Agree|I agree|Concordo)$/i, /^(Allow all|Permitir tudo)$/i];
  for (const label of labels) {
    const buttons = page.getByRole("button", { name: label });
    for (let index = (await buttons.count().catch(() => 0)) - 1; index >= 0; index -= 1) {
      const button = buttons.nth(index);
      if (!await button.isVisible().catch(() => false)) continue;
      await button.click({ timeout: 3_000 }).catch(() => undefined);
      await page.waitForTimeout(150);
      break;
    }
  }
}

async function acceptCommonAgreementCheckbox(page: Page): Promise<void> {
  const body = await page.locator("body").innerText().catch(() => "");
  if (!/(?:I've read and agreed|I have read and agree|Li e concordo|Li e aceito|Eu li e concordo).{0,160}(?:User Agreement|Terms|Privacy Policy|Contrato|Pol[ií]tica)/is.test(body)) return;
  const checkboxes = page.locator('input[type="checkbox"]');
  for (let index = 0, count = await checkboxes.count().catch(() => 0); index < count; index += 1) {
    const checkbox = checkboxes.nth(index);
    if (!await checkbox.isVisible().catch(() => false)) continue;
    if (!await checkbox.isChecked().catch(() => false)) await checkbox.check({ timeout: 3_000 }).catch(() => checkbox.click({ timeout: 3_000 }).catch(() => undefined));
    break;
  }
}

const HUMAN_VERIFICATION_WIDGET = 'iframe[src*="captcha" i], [data-sitekey], input[name*="captcha" i]';

function containsHumanVerification(text: string): boolean {
  return /\bcaptcha\b/i.test(text)
    || /verify (?:that )?you(?:'re| are) human/i.test(text)
    || /prove (?:that )?you(?:'re| are) human/i.test(text)
    || /verifique (?:que )?voc[eê] [eé] humano/i.test(text)
    || /confirme (?:que )?voc[eê] [eé] humano/i.test(text)
    || /slide to verify/i.test(text)
    || /arraste.{0,30}(?:verificar|confirmar)/i.test(text)
    || /deslize.{0,30}(?:verificar|confirmar)/i.test(text);
}

async function prepareCommonPage(page: Page): Promise<void> {
  await dismissCommonTransientOverlay(page);
  await acceptCommonTermsAndCookies(page);
  await acceptCommonAgreementCheckbox(page);
}

async function attemptCommonSsoLogin(page: Page): Promise<boolean> {
  const labels = [/(?:Continue|Sign in|Log in|Entrar|Continuar).*(?:Google)/i, /(?:Google).*(?:Continue|Sign in|Log in|Entrar|Continuar)/i, /(?:Continue|Sign in|Log in|Entrar|Continuar).*(?:Microsoft)/i, /(?:Microsoft).*(?:Continue|Sign in|Log in|Entrar|Continuar)/i];
  for (const label of labels) for (const role of ["button", "link"] as const) {
    const candidates = page.getByRole(role, { name: label });
    for (let index = 0, count = await candidates.count().catch(() => 0); index < count; index += 1) {
      const candidate = candidates.nth(index);
      if (!await candidate.isVisible().catch(() => false)) continue;
      await candidate.click({ timeout: 5_000 }).catch(() => undefined);
      await page.waitForTimeout(1_000).catch(() => undefined);
      return true;
    }
  }
  return false;
}

function afterLast(text: string, needle: string): string {
  const index = text.lastIndexOf(needle);
  return index >= 0 ? text.slice(index + needle.length) : "";
}

function cutAtFirst(text: string, markers: string[]): string {
  let end = text.length;
  for (const marker of markers) {
    const index = text.indexOf(marker);
    if (index >= 0 && index < end) end = index;
  }
  return text.slice(0, end);
}

function removeLines(text: string, lines: RegExp[]): string {
  return text.split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !lines.some((pattern) => pattern.test(line)))
    .join("\n")
    .trim();
}

const extraSiteSelectors: Record<string, Pick<ConfigurableWebSite,
  "accountSelector" | "inputSelectors" | "submitSelectors" | "submitWaitMs" | "responseSelectors" | "userTurnSelectors">> = {
  "maritaca-web": {
    accountSelector: 'button[aria-label="Minha conta" i], button[aria-label="My account" i]',
    inputSelectors: ["form textarea#input-text-field"],
    submitSelectors: ['form:has(textarea#input-text-field) button[aria-label="send" i]'],
    responseSelectors: ['.paced-stream:has(+ [data-testid="assistant-actions"])'],
    userTurnSelectors: ['[data-testid="user-message-row"]'],
  },
  "poe-web": {
    accountSelector: 'a[href="/settings"][aria-label]',
    inputSelectors: ['textarea[class*="GrowingTextArea_textArea__"]'],
    submitSelectors: ['button[aria-label="Enviar mensagem" i]', 'button[aria-label="Send message" i]'],
    responseSelectors: ['[data-complete="true"] [class*="Message_leftSideMessageBubble__"] [class*="Markdown_markdownContainer__"]'],
    userTurnSelectors: ['[class*="Message_rightSideMessageBubble__"]'],
  },
  "copilot-web": {
    accountSelector: [
      '[role="button"][aria-label$=" Conta pessoal" i]',
      '[role="button"][aria-label$=" Personal account" i]',
      '[data-testid="nav-footer-cta"] div.R09Rd0JW[role="button"][aria-label]:not([aria-label=""])',
    ].join(", "),
    inputSelectors: ['[contenteditable="true"][role="textbox"]'],
    submitSelectors: ['button[aria-label="Enviar" i]', 'button[aria-label="Send" i]'],
    submitWaitMs: 5_000,
    responseSelectors: ['[data-testid="markdown-reply"][data-message-type="Chat"]'],
    userTurnSelectors: ['[data-testid="chatQuestion"]'],
  },
  "mistral-web": {
    accountSelector: 'aside button[data-menu-trigger][aria-label$=" da conta" i], aside button[data-menu-trigger][aria-label*="account menu" i]',
    inputSelectors: ['form .ProseMirror[contenteditable="true"]'],
    submitSelectors: ['form:has(.ProseMirror[contenteditable="true"]) button[type="submit"]'],
    responseSelectors: ['[data-message-author-role="assistant"] [data-testid="text-message-part"]'],
    userTurnSelectors: ['[data-message-author-role="user"]'],
  },
};

export const ROUTER_WEB_SITES: ConfigurableWebSite[] = [
  {
    id: "qwen-web",
    model: "qwen-web",
    host: "chat.qwen.ai",
    startUrl: "https://chat.qwen.ai/",
    contextWindow: 128000,
    inputSelectors: ['textarea[placeholder*="Qwen"]', "textarea.message-input-textarea", "textarea"],
    submitSelectors: ["button.send-button", 'button[aria-label="Enviar"]', 'button[aria-label="Send"]'],
    responseSelectors: [".qwen-markdown", ".markdown-body", '[class*="markdown"]'],
    stopSelectors: ['button[aria-label*="Stop"]', 'button[aria-label*="Parar"]', '[class*="stop"]'],
    attentionPatterns: [/confirme sua idade/i, /confirm your age/i, /ano de nascimento/i, /birth year/i, /year of birth/i, /date of birth/i, /birthdate/i],
    preparePage: confirmQwenAgeIfPresent,
    parseBodyText(body, prompt) {
      const segment = cutAtFirst(afterLast(body, prompt), ["\nAutomático\n", "\nO conteúdo gerado por IA"]);
      return removeLines(segment, [/^Pensamento concluído$/i, /^Thinking completed$/i]);
    },
    sanitizeResponse(text) {
      return removeLines(text, [/^Pensamento concluído$/i, /^Thinking completed$/i]);
    },
  },
  {
    id: "deepseek-web",
    model: "deepseek-web",
    host: "chat.deepseek.com",
    startUrl: "https://chat.deepseek.com/",
    contextWindow: 128000,
    inputSelectors: ['textarea[placeholder*="DeepSeek"]', "textarea"],
    responseSelectors: [".ds-markdown", '[class*="markdown"]'],
    stopSelectors: ['button[aria-label*="Stop"]', 'button[aria-label*="Parar"]'],
    parseBodyText(body, prompt) {
      const segment = cutAtFirst(afterLast(body, prompt), ["\nInstantâneo, Especialista", "\nGerado por IA"]);
      return segment.trim();
    },
  },
  {
    id: "kimi-web",
    model: "kimi-web",
    host: "www.kimi.ai",
    startUrl: "https://www.kimi.ai/pt-br",
    contextWindow: 128000,
    inputSelectors: ['div[contenteditable="true"][role="textbox"]', ".chat-input-editor", 'div[contenteditable="true"]', '[role="textbox"]', "textarea"],
    submitSelectors: [".send-button-container:has(svg.send-icon)"],
    sessionAttentionSelector: '.login-desktop-oversea [data-testid="login-send-code"]',
    responseSelectors: [".markdown-container .markdown", ".markdown-container", '[class*="assistant"]', ".prose", "article", '[class*="message"]', '[class*="chat-item"]'],
    // Kimi keeps text in its composer after a successful Enter submission on
    // some builds. A new user bubble is the deterministic acknowledgement for
    // the tool-result continuation, avoiding a false ambiguous-dispatch 409.
    userTurnSelectors: ['[data-message-author-role="user"]', '[data-testid*="user-message"]', '[class*="user-message"]'],
    attentionPatterns: [/muitas pessoas est[aã]o conversando com o Kimi/i, /too many people are chatting with Kimi/i, /Kimi is (?:at capacity|busy)/i],
    preparePage: dismissKimiCapacityNoticeIfPresent,
    stopSelectors: ['button[aria-label*="Stop"]', '[data-testid*="stop"]', '[class*="stop"]'],
    parseBodyText(body, prompt) {
      const segment = cutAtFirst(afterLast(body, prompt), ["\nPergunte qualquer coisa", "\nAsk anything"]);
      return removeLines(segment, [/^Editar$/i, /^Copiar$/i, /^Compartilhar$/i, /^Racioc[ií]nio conclu[ií]do$/i, /^Raciocinando$/i]);
    },
    sanitizeResponse(text) {
      return removeLines(text, [/^Editar$/i, /^Copiar$/i, /^Compartilhar$/i, /^Racioc[ií]nio conclu[ií]do$/i, /^Raciocinando$/i]);
    },
  },
  {
    id: "zai-web",
    model: "zai-web",
    host: "chat.z.ai",
    startUrl: "https://chat.z.ai/",
    contextWindow: 128000,
    inputSelectors: ['textarea[placeholder*="help you"]', "textarea"],
    submitSelectors: ['button[type="submit"]'],
    responseSelectors: ['.chat-assistant.markdown-prose', '.chat-assistant', '[data-message-author-role="assistant"]'],
    stopSelectors: ['button[aria-label*="Stop"]', 'button[aria-label*="Parar"]'],
    preparePage: dismissZaiTourIfPresent,
    parseBodyText(body, prompt) {
      const segment = cutAtFirst(afterLast(body, prompt), ["\nDeep Think\n", "\nMax\n"]);
      return removeLines(segment, [
        /^Thought Process$/i,
        /^Thinking(?:\.{3}|…)?$/i,
        /^Share$/i,
        /^(Show|Hide) full message$/i,
        /^GLM[-\s]\d[\w.\s-]*$/i,
        /^Connect IM$/i,
        /^Stop$/i,
        /^Parar$/i,
      ]);
    },
    sanitizeResponse(text) {
      return removeLines(text, [
        /^Thought Process$/i,
        /^Thinking(?:\.{3}|…)?$/i,
        /^Share$/i,
        /^(Show|Hide) full message$/i,
        /^GLM[-\s]\d[\w.\s-]*$/i,
        /^Connect IM$/i,
        /^Stop$/i,
        /^Parar$/i,
      ]);
    },
  },
  {
    id: "mimo-web",
    model: "mimo-web",
    host: "aistudio.xiaomimimo.com",
    startUrl: "https://aistudio.xiaomimimo.com/#/c",
    contextWindow: 128000,
    inputSelectors: ['textarea[placeholder*="Ask me anything"]', "textarea", 'div[contenteditable="true"]', '[role="textbox"]'],
    responseSelectors: [".markdown-blocks", ".markdown-body", '[class*="markdown"]', '[class*="assistant"]', ".prose", '[class*="message"]', '[class*="chat"]'],
    stopSelectors: ['button[aria-label*="Stop"]', '[class*="stop"]'],
    attentionPatterns: [/MiMo Studio updated\.\s*Refresh your page/i],
    attentionUrlPatterns: [/^https:\/\/account\.xiaomi\.com\//i],
    parseBodyText(body, prompt) {
      const segment = cutAtFirst(afterLast(body, prompt), ["\nTranslate\n", "\nQuestion Answering\n"]);
      return removeLines(segment, [
        /^MiMo-V\S+$/i,
        /^Working$/i,
        /^🦀\s*OpenClaw$/i,
        /^OpenClaw$/i,
        /^Finished thinking$/i,
        /^Thinking$/i,
        /^Thought for\s+\d+(?:\.\d+)?\s+seconds?$/i,
        /^View process$/i,
      ]);
    },
    sanitizeResponse(text) {
      return removeLines(text, [
        /^MiMo-V\S+$/i,
        /^Working$/i,
        /^🦀\s*OpenClaw$/i,
        /^OpenClaw$/i,
        /^Finished thinking$/i,
        /^Thinking$/i,
        /^Thought for\s+\d+(?:\.\d+)?\s+seconds?$/i,
        /^View process$/i,
      ]);
    },
  },
  {
    id: "perplexity-web",
    model: "perplexity-web",
    host: "www.perplexity.ai",
    startUrl: "https://www.perplexity.ai/",
    contextWindow: 128000,
    inputSelectors: ['div[contenteditable="true"]', '[role="textbox"]', "textarea"],
    responseSelectors: ['[class*="prose"]', '[class*="break-words"][class*="font-sans"]', '[class*="markdown"]', '[class*="gap-y-sm"]'],
    stopSelectors: ['button[aria-label*="Stop"]', '[class*="stop"]', '[class*="generating"]'],
    parseBodyText(body, prompt) {
      return afterLast(body, prompt).trim();
    },
  },
  {
    id: "grok-web",
    model: "grok-web",
    host: "grok.com",
    startUrl: "https://grok.com/",
    contextWindow: 128000,
    inputSelectors: [
      // Grok's active composer is localized independently from its visible
      // placeholder. Keep the observed PT-BR aria label and the current EN
      // placeholder variant before the older labels below.
      'div[contenteditable="true"][role="textbox"][aria-label="Enviar mensagem para Grok"]',
      'div[contenteditable="true"][role="textbox"][placeholder*="Ask, create images, or build anything"]',
      'textarea[placeholder*="Ask, create images, or build anything"]',
      'div[contenteditable="true"][role="textbox"][aria-label="Ask Grok anything"]',
      'div[contenteditable="true"][role="combobox"][aria-label="Ask Grok anything"]',
      'div[contenteditable="true"][role="textbox"][aria-label="Pergunte ao Grok qualquer coisa"]',
      'div[contenteditable="true"][role="combobox"][aria-label="Pergunte ao Grok qualquer coisa"]',
    ],
    responseSelectors: ['[data-testid="assistant-message"]'],
    stopSelectors: ['button[aria-label*="Stop"]', 'button[aria-label*="Parar"]'],
    attentionPatterns: [
      /Alta procura/i,
      /tente novamente em breve/i,
      /Grok não conseguiu concluir a resposta/i,
      /tente novamente mais tarde ou use um modelo diferente/i,
      /CAPTCHA/i,
      /verifique que voc[eê] [eé] humano/i,
      /verify you are human/i,
      /high demand/i,
      /Grok (?:could not|couldn't) (?:complete|finish)/i,
      /try again (?:shortly|later)/i,
    ],
    parseBodyText(body, prompt) {
      return removeLines(afterLast(body, prompt), [/^Grok$/i]);
    },
    sanitizeResponse(text) {
      return removeLines(text, [/^Grok$/i]);
    },
  },
  {
    id: "meta-web",
    model: "meta-web",
    host: "www.meta.ai",
    startUrl: "https://www.meta.ai/",
    contextWindow: 128000,
    inputSelectors: ['[data-testid="composer-input"][role="textbox"]', 'textarea[data-testid="composer-input"]', '[role="textbox"]', "textarea"],
    submitSelectors: ['[data-testid="composer-send-button"]', '[aria-label="Enviar"]', '[aria-label="Send"]'],
    responseSelectors: ['[data-testid="assistant-message"]', ".ur-markdown", ".markdown-content"],
    // Meta's send button currently includes Tailwind classes such as
    // `...gradient-...-stop1`. A broad `[class*="stop"]` selector therefore
    // reports a false streaming state forever after the response is complete.
    stopSelectors: ['button[aria-label*="Stop"]', 'button[aria-label*="Parar"]'],
    parseBodyText(body, prompt) {
      // Meta can render an A/B preference card around two answers. Keep only
      // the first answer and never surface its controls as assistant text.
      const firstAnswer = cutAtFirst(afterLast(body, prompt), ["\nResposta 2\n", "\nResponse 2\n"]);
      return removeLines(firstAnswer, [
        /^(Mostrar racioc[ií]nio|Show reasoning|View reasoning)$/i,
        /^Qual resposta voc[eê] prefere\?$/i,
        /^Which response do you prefer\?$/i,
        /^Resposta 1$/i,
        /^Response 1$/i,
        /^Pular$/i,
        /^Skip$/i,
        /^Prefiro esta resposta$/i,
        /^I prefer this response$/i,
      ]);
    },
    sanitizeResponse(text) {
      const firstAnswer = cutAtFirst(text, ["\nResposta 2\n", "\nResponse 2\n"]);
      return removeLines(firstAnswer, [
        /^(Mostrar racioc[ií]nio|Show reasoning|View reasoning)$/i,
        /^Qual resposta voc[eê] prefere\?$/i,
        /^Which response do you prefer\?$/i,
        /^Resposta 1$/i,
        /^Response 1$/i,
        /^Pular$/i,
        /^Skip$/i,
        /^Prefiro esta resposta$/i,
        /^I prefer this response$/i,
      ]);
    },
  },
  ...EXTRA_WEB_MODELS.map((model): ConfigurableWebSite => ({
    ...model, model: model.id, existingTabOnly: true, contextWindow: 16_000,
    accountSelector: model.id === "amazonia-web"
      ? 'header button[aria-haspopup="menu"]:has(> div > span[title]):has(> p)' : undefined,
    responseFooterSelector: model.id === "amazonia-web" ? ":scope > div.flex.items-center.gap-4" : undefined,
    inputSelectors: [...(model.id === "amazonia-web" ? ["form textarea#message"] : []),
      '[data-testid="chat-input"] textarea', 'textarea[data-testid="chat-input"]',
      '[contenteditable="true"][role="textbox"]', 'form:has(button[type="submit"]) textarea'],
    submitSelectors: [...(model.id === "amazonia-web" ? ['form:has(textarea#message) button[type="submit"]'] : []),
      'button[data-testid="send-button"]', 'button[aria-label="Send" i]',
      'button[aria-label="Send message" i]', 'button[aria-label="Enviar" i]'],
    responseSelectors: [
      ...(model.id === "amazonia-web" ? ["main div.flex.gap-2 > div.prose:has(> div.flex.items-center.gap-4 button[data-variant])"] : []),
      '[data-message-author-role="assistant"]', '[data-testid="assistant-message"]',
    ],
    userTurnSelectors: [
      ...(model.id === "amazonia-web" ? ["main div.self-end > div.prose"] : []),
      '[data-message-author-role="user"]', '[data-testid="user-message"]',
    ],
    stopSelectors: ['button[aria-label="Stop" i]', 'button[aria-label="Stop generating" i]'],
    parseBodyText: () => "",
    ...extraSiteSelectors[model.id],
  })),
];

export class ConfigurableWebAdapter implements ProviderAdapter {
  readonly id: string;
  readonly family = "web" as const;
  private browser: Browser | null = null;
  private context: BrowserContext | null = null;
  private page: Page | null = null;
  private queue: Promise<unknown> = Promise.resolve();
  private readonly planner: HostToolPlanner;
  private readonly plannerOwnedTasks = new Set<string>();

  constructor(private readonly site: ConfigurableWebSite, private readonly options: {
    cdpUrl: string;
    plannerBaseUrl?: string;
    plannerModel?: string;
    plannerFetch?: typeof fetch;
  }) {
    this.id = site.id;
    this.planner = new HostToolPlanner({
      baseUrl: options.plannerBaseUrl,
      model: options.plannerModel ?? "qwen3.5:2b",
      fetch: options.plannerFetch,
    });
  }

  async capabilities(): Promise<ProviderCapabilities> {
    return { text: true, vision: false, tools: true, streaming: false, contextWindow: this.site.contextWindow, sensitiveAllowed: true };
  }

  async listModels(): Promise<ModelDescriptor[]> {
    return [{ id: this.site.model, providerId: this.id, family: this.family }];
  }

  async health(): Promise<ProviderHealth> {
    const healthTask = async (): Promise<ProviderHealth> => withCdpLease(async () => {
      try {
        const page = await this.getPage(false);
        if (this.site.existingTabOnly) return await this.existingTabHealth(page);
        await prepareCommonPage(page);
        await this.site.preparePage?.(page);
        const body = await page.locator("body").innerText().catch(() => "");
        if (this.site.attentionPatterns?.some((pattern) => pattern.test(body))) {
          return { available: false };
        }
        const input = await this.findInput(page);
        return { available: Boolean(input) && matchesWebTarget(page.url(), this.site) };
      } catch (error) {
        if (error instanceof ProviderFailure && error.details?.reason === "cdp_tab_missing") {
          return { available: false, unavailableReason: "cdp_tab_missing" };
        }
        if (error instanceof ProviderFailure && error.details?.reason === "cdp_tab_ambiguous") {
          return { available: false, unavailableReason: "cdp_tab_ambiguous" };
        }
        return { available: false };
      } finally {
        await this.disconnect();
      }
    });
    const next = this.queue.then(healthTask, healthTask);
    this.queue = next.then(() => undefined, () => undefined);
    return next;
  }

  async run(request: ProviderRequest, context: ProviderExecutionContext): Promise<ProviderResult> {
    const task = async (): Promise<ProviderResult> => {
      const continuation = request.metadata?.continuation === true;
      const existing = this.site.existingTabOnly ? await withCdpLease(() => this.getPage(false)) : undefined;
      if (existing) await this.assertExistingTabReady(existing);
      if (!continuation) {
        this.plannerOwnedTasks.delete(context.taskId);
        this.planner.takeFinalInstruction(context.taskId);
      }
      const externalResult = activeWebToolResultText(request.input, continuation);
      let finalInstruction = externalResult !== undefined
        ? this.planner.takeFinalInstruction(context.taskId)
        : undefined;
      const requiresTools = request.metadata?.requires_tools === true && Boolean(request.tools?.length);
      if (requiresTools && !finalInstruction) {
        const planned = await this.planner.plan(request, context);
        if (planned) {
          this.plannerOwnedTasks.add(context.taskId);
          return planned;
        }
      }

      if (continuation) finalInstruction ??= this.planner.takeFinalInstruction(context.taskId);
      if (externalResult !== undefined && !finalInstruction) {
        finalInstruction = "Answer the user's request using only the actual external result supplied by the local application. Do not claim that any additional operation ran.";
      }
      if (externalResult !== undefined
        && (shouldReturnExactExternalResult(finalInstruction) || requestDemandsExactExternalResult(request.input))) {
        this.plannerOwnedTasks.delete(context.taskId);
        return { output: { output_text: externalResult } };
      }
      const plannerOnlyContinuation = this.plannerOwnedTasks.delete(context.taskId);
      const page = existing ?? await withCdpLease(() => this.getPage(!continuation || plannerOnlyContinuation));
      await this.assertSessionReady(page);
      if (!matchesWebTarget(page.url(), this.site)) {
        throw new ProviderFailure(`${this.id} left the provider site and requires browser sign-in or attention`, false, false, {
          reason: "browser_attention_required",
          url: page.url(),
        });
      }
      if (!existing) await prepareCommonPage(page);
      await this.site.preparePage?.(page);
      let preflightBody = await page.locator("body").innerText().catch(() => "");
      if (await this.hasBrowserVerification(page, preflightBody)) {
        throw new ProviderFailure(`${this.id} requires human verification in the browser before Router Web can continue`, false, false, {
          reason: "human_verification_required",
          url: page.url(),
        });
      }
      // Age dialogs can mount after the initial composer-readiness check.
      // Give the provider-specific preparation one chance once it is visible.
      if (this.site.preparePage && this.site.attentionPatterns?.some((pattern) => pattern.test(preflightBody))) {
        await prepareCommonPage(page);
        await this.site.preparePage(page);
        preflightBody = await page.locator("body").innerText().catch(() => "");
        if (containsHumanVerification(preflightBody)) {
          throw new ProviderFailure(`${this.id} requires human verification in the browser before Router Web can continue`, false, false, {
            reason: "human_verification_required",
            url: page.url(),
          });
        }
      }
      if (!existing && this.site.attentionPatterns?.some((pattern) => pattern.test(preflightBody))) {
        const attemptedSso = await attemptCommonSsoLogin(page);
        if (attemptedSso) {
          await prepareCommonPage(page);
          await this.site.preparePage?.(page);
          await page.waitForTimeout(1_000).catch(() => undefined);
          preflightBody = await page.locator("body").innerText().catch(() => "");
        }
      }
      const attention = this.site.attentionPatterns?.find((pattern) => pattern.test(preflightBody));
      if (attention) {
        throw new ProviderFailure(`${this.id} requires user attention in the browser before Router Web can continue`, false, false, {
          reason: "browser_attention_required",
        });
      }
      let input = await this.findInput(page);
      if (!input) throw new ProviderFailure(`${this.id} is open but its prompt input was not found`, false, true);

      const responseRequest = finalInstruction && externalResult
        ? { ...request, tools: undefined, input: webToolSynthesisInput(request.input, externalResult) }
        : { ...request, tools: undefined };
      const prompt = buildWebProviderPrompt(responseRequest);
      const baseline = await this.responseSnapshot(page);
      const baselineUserTurns = await this.userTurnCount(page);
      const baselineBody = await page.locator("body").innerText().catch(() => "");

      input = await this.waitForInput(page, 5_000);
      if (!input) throw new ProviderFailure(`${this.id} lost its prompt input before submission`, false, true);
      input = await this.fillPrompt(page, input, prompt);
      // Some providers mount onboarding/age overlays only after focusing or
      // editing the composer. Resolve them before the first and only send.
      if (existing) await this.assertExistingTabReady(page);
      else await prepareCommonPage(page);
      await this.site.preparePage?.(page);
      await this.assertSessionReady(page);
      if (!await this.submitWithButton(page)) {
        if (existing) throw new ProviderFailure("Provider send control could not be verified", false, false);
        await input.press("Enter");
      }
      if (!await this.waitForPromptSubmission(page, input, baseline, baselineUserTurns)) {
        throw new TokenFreeError(
          "PROVIDER_POST_DISPATCH_AMBIGUITY",
          `${this.id} received a submission action but the page did not acknowledge it; the request was not replayed`,
          { providerId: this.id, phase: "submit_ack" },
        );
      }

      // A continuation is a new, serialized browser turn that asks the web
      // model to synthesize a result returned by the client executor. Give it
      // its own bounded budget independently of an ordinary browser turn.
      const responseTimeoutMs = continuation && externalResult !== undefined
        ? browserToolContinuationTimeoutMs()
        : browserResponseTimeoutMs(120_000);
      const deadline = Date.now() + responseTimeoutMs;
      let last = "";
      let stable = 0;
      while (Date.now() < deadline) {
        await page.waitForTimeout(1_250);
        if (!matchesWebTarget(page.url(), this.site)) {
          throw new ProviderFailure(`${this.id} left the provider site and requires browser sign-in or attention`, false, false, {
            reason: "browser_attention_required",
            url: page.url(),
          });
        }
        if (await this.isStreaming(page)) continue;
        const snapshot = await this.responseSnapshot(page);
        let current = isFreshBrowserResponse(baseline, snapshot) ? snapshot.text : "";
        if (!current) {
          const body = await page.locator("body").innerText().catch(() => "");
          if (await this.hasBrowserVerification(page, body)) {
            throw new ProviderFailure(`${this.id} requires human verification in the browser before Router Web can continue`, false, false, {
              reason: "human_verification_required",
              url: page.url(),
            });
          }
          const attention = this.site.attentionPatterns?.find((pattern) => pattern.test(body));
          if (attention) {
            throw new ProviderFailure(`${this.id} requires user attention in the browser before Router Web can continue`, false, false, {
              reason: "browser_attention_required",
            });
          }
          if (body !== baselineBody) current = this.site.parseBodyText(body, prompt);
        }
        current = (this.site.sanitizeResponse ? this.site.sanitizeResponse(current) : current).trim();
        if (this.site.attentionPatterns?.some((pattern) => pattern.test(current))) {
          throw new ProviderFailure(`${this.id} is temporarily unavailable or requires attention in the browser`, false, false, {
            reason: "browser_attention_required",
          });
        }
        if (!current || current === prompt) continue;
        if (current === last) stable += 1;
        else { last = current; stable = 0; }
        if (stable >= 2) return { output: { output_text: current }, metadata: { response_source: "browser", browser_provider: this.id } };
      }
      throw new TokenFreeError(
        "PROVIDER_POST_DISPATCH_AMBIGUITY",
        "The browser accepted the request, but a final answer could not be confirmed. The request was not replayed.",
        { providerId: this.id, phase: "response_wait", responseTimeoutMs },
      );
    };

    const runTask = async () => {
      try { return await task(); }
      finally { await this.disconnect(); }
    };
    const next = this.queue.then(runTask, runTask);
    this.queue = next.then(() => undefined, () => undefined);
    return next;
  }

  private async disconnect(): Promise<void> {
    const browser = this.browser;
    this.browser = null;
    this.context = null;
    this.page = null;
    if (browser?.isConnected()) await browser.close().catch(() => undefined);
  }

  private async getPage(freshConversation: boolean): Promise<Page> {
    if (!this.browser || !this.browser.isConnected()) {
      await inspectDedicatedCdpEndpoint(this.options.cdpUrl);
      this.browser = await chromium.connectOverCDP(this.options.cdpUrl);
      this.context = this.browser.contexts()[0] ?? null;
    }
    if (!this.context) throw new Error("Chrome CDP context is unavailable");

    if (this.site.existingTabOnly) {
      const matches = (page: Page) => matchesWebTarget(page.url(), this.site);
      await waitForExistingCdpPage(this.context, matches);
      const pages = this.context.pages().filter(page => !page.isClosed() && matches(page));
      if (pages.length !== 1) {
        throw new ProviderFailure("Provider requires exactly one dedicated browser tab", false, false, {
          reason: pages.length ? "cdp_tab_ambiguous" : "cdp_tab_missing",
        });
      }
      return pages[0]!;
    }

    const attentionPage = this.context.pages().find((page) =>
      !page.isClosed() && this.site.attentionUrlPatterns?.some((pattern) => pattern.test(page.url())));
    if (attentionPage) {
      const providerPages = this.context.pages().filter((page) =>
        !page.isClosed() && matchesWebTarget(page.url(), this.site));
      let readyProviderPage: Page | null = null;
      for (const candidate of providerPages) {
        await prepareCommonPage(candidate);
        await this.site.preparePage?.(candidate);
        let body = await candidate.locator("body").innerText().catch(() => "");
        if (this.site.attentionPatterns?.some((pattern) => pattern.test(body))) {
          // The dedicated browser profile may already hold an approved SSO
          // session. Reuse that session and re-check the actual provider page;
          // human-verification challenges remain fail-closed below.
          const attemptedSso = await attemptCommonSsoLogin(candidate);
          if (attemptedSso) {
            await candidate.waitForTimeout(1_000).catch(() => undefined);
            await prepareCommonPage(candidate);
            await this.site.preparePage?.(candidate);
            body = await candidate.locator("body").innerText().catch(() => "");
          }
        }
        if (containsHumanVerification(body)) continue;
        if (await this.findInput(candidate)) {
          readyProviderPage = candidate;
          break;
        }
      }
      if (!readyProviderPage) {
        await prepareCommonPage(attentionPage);
        let body = await attentionPage.locator("body").innerText().catch(() => "");
        if (!containsHumanVerification(body)) {
          const attemptedSso = await attemptCommonSsoLogin(attentionPage);
          if (attemptedSso) {
            await attentionPage.waitForTimeout(1_000).catch(() => undefined);
            await prepareCommonPage(attentionPage);
            body = await attentionPage.locator("body").innerText().catch(() => "");
          }
        }
        if (containsHumanVerification(body)) {
          this.page = attentionPage;
          return this.page;
        }
        this.page = attentionPage;
        return this.page;
      }
    }

    const hydrated = await waitForExistingCdpPage(this.context, (page) => matchesWebTarget(page.url(), this.site));
    const matchingPages = this.context.pages().filter((page) => matchesWebTarget(page.url(), this.site));
    if (hydrated && !matchingPages.includes(hydrated)) matchingPages.unshift(hydrated);
    let usablePage: Page | null = null;
    for (const candidate of matchingPages) {
      await prepareCommonPage(candidate);
      await this.site.preparePage?.(candidate);
      let body = await candidate.locator("body").innerText().catch(() => "");
      if (this.site.attentionPatterns?.some((pattern) => pattern.test(body))) {
        const attemptedSso = await attemptCommonSsoLogin(candidate);
        if (attemptedSso) {
          await candidate.waitForTimeout(1_000).catch(() => undefined);
          await prepareCommonPage(candidate);
          await this.site.preparePage?.(candidate);
          body = await candidate.locator("body").innerText().catch(() => "");
        }
      }
      if (containsHumanVerification(body) || this.site.attentionPatterns?.some((pattern) => pattern.test(body))) continue;
      if (await this.findInput(candidate)) {
        usablePage = candidate;
        break;
      }
    }

    this.page = usablePage ?? matchingPages[0] ?? null;
    const createdPage = !this.page;
    if (!this.page) {
      this.page = await this.context.newPage();
    }
    if (createdPage || freshConversation || !matchesWebTarget(this.page.url(), this.site)) {
      // Each configurable provider already has an explicit input-readiness
      // probe below. Waiting only for navigation commit avoids false 30s
      // timeouts on SPA sites whose DOMContentLoaded lifecycle is unreliable.
      await this.page.goto(this.site.startUrl, { waitUntil: "commit", timeout: 30_000 });
      await this.waitForInput(this.page, 10_000);
      if (freshConversation) await this.waitForFreshConversation(this.page);
    }
    return this.page;
  }

  private async hasBrowserVerification(page: Page, body: string): Promise<boolean> {
    if (!this.site.existingTabOnly) return containsHumanVerification(body);
    if (await page.locator(HUMAN_VERIFICATION_WIDGET).filter({ visible: true }).count()) return true;
    if (!containsHumanVerification(body)) return false;
    const excluded = [
      ...(this.site.userTurnSelectors ?? []),
      ...(this.site.responseSelectors ?? []),
      "textarea", "[contenteditable=\"true\"]", "script", "style",
    ];
    // An attached note can mention CAPTCHA in the transcript. Inspect the
    // surrounding interface without interpreting chat messages as UI controls.
    const interfaceText = await page.locator("body").evaluate((element, selectors) => {
      const skip = selectors.join(", ");
      const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
      const parts: string[] = [];
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const parent = node.parentElement;
        if (!parent || parent.closest(skip) || !parent.getClientRects().length) continue;
        if (getComputedStyle(parent).visibility !== "visible") continue;
        parts.push(node.textContent ?? "");
      }
      return parts.join(" ");
    }, excluded).catch(() => body);
    return containsHumanVerification(interfaceText);
  }

  private async existingTabHealth(page: Page): Promise<ProviderHealth> {
    if (!matchesWebTarget(page.url(), this.site)) return { available: false, unavailableReason: "cdp_tab_missing" };
    const visible = (selector: string) => page.locator(selector).filter({ visible: true }).count();
    if (await visible(HUMAN_VERIFICATION_WIDGET)) {
      return { available: false, unavailableReason: "captcha_required" };
    }
    if (/\/(?:login|signin|sign-in|auth)(?:\/|$)/i.test(new URL(page.url()).pathname)
      || await visible('input[type="password"], input[autocomplete="one-time-code"], [data-testid="login-form"]')) {
      return { available: false, unavailableReason: "auth_required" };
    }
    const accountSelector = this.site.accountSelector
      ?? '[data-testid="user-menu"], [data-testid="account-menu"], button[aria-label="User menu" i], button[aria-label="Account menu" i], a[href$="/logout"], button[aria-label="Sign out" i]';
    if (!await visible(accountSelector)) {
      return { available: false, unavailableReason: "auth_unconfirmed" };
    }
    const input = await this.findInput(page);
    if (!input) return { available: false, unavailableReason: "composer_missing" };
    const interactive = await input.evaluate(element =>
      getComputedStyle(element).pointerEvents !== "none" && !element.closest("[inert]"),
    );
    if (!interactive) return { available: false, unavailableReason: "composer_blocked" };
    return { available: true };
  }

  private async assertExistingTabReady(page: Page): Promise<void> {
    const health = await this.existingTabHealth(page);
    if (!health.available) throw new ProviderFailure("Existing provider tab requires manual attention", false, false, {
      reason: health.unavailableReason,
    });
  }

  private async waitForFreshConversation(page: Page): Promise<void> {
    if (!this.site.userTurnSelectors?.length) return;
    const deadline = Date.now() + 8_000;
    while (Date.now() < deadline) {
      const userTurns = await this.userTurnCount(page);
      if (userTurns === 0) return;
      await page.waitForTimeout(200);
    }
    throw new ProviderFailure(
      `${this.id} did not clear the previous conversation before the new Router Web turn`,
      false,
      true,
      { reason: "stale_conversation" },
    );
  }

  private async waitForInput(page: Page, timeoutMs: number): Promise<Locator | null> {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const input = await this.findInput(page);
      if (input) return input;
      await page.waitForTimeout(250);
    }
    return null;
  }

  private async findInput(page: Page): Promise<Locator | null> {
    for (const selector of this.site.inputSelectors) {
      const items = page.locator(selector);
      const count = await items.count().catch(() => 0);
      for (let index = count - 1; index >= 0; index -= 1) {
        const item = items.nth(index);
        const visible = await item.isVisible().catch(() => false);
        const editable = await item.isEditable().catch(() => false);
        if (visible && editable) return item;
      }
    }
    return null;
  }

  private async fillPrompt(page: Page, initialInput: Locator, prompt: string): Promise<Locator> {
    let input = initialInput;
    let lastError: unknown;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        await input.fill(prompt, { timeout: 15_000 });
        const value = await this.composerText(input);
        if (composerHasCompletePrompt(value, prompt)) return input;
        lastError = new Error(`${this.id} prompt composer did not retain the complete prompt`);
      } catch (error) {
        lastError = error;
      }
      input = await this.waitForInput(page, 5_000) ?? input;
      await page.waitForTimeout(250);
    }
    throw new ProviderFailure(`${this.id} could not populate its prompt composer reliably`, false, true, {
      reason: "composer_fill_failed",
      cause: lastError instanceof Error ? lastError.message : String(lastError ?? "unknown"),
    });
  }

  private async composerText(input: Locator): Promise<string> {
    const tag = await input.evaluate((element) => element.tagName.toLowerCase()).catch(() => "");
    if (tag === "textarea" || tag === "input") {
      return input.inputValue().catch(() => "");
    }
    return input.innerText().catch(async () => input.textContent().then((value) => value ?? "").catch(() => ""));
  }

  private async userTurnCount(page: Page): Promise<number> {
    for (const selector of this.site.userTurnSelectors ?? []) {
      const count = await page.locator(selector).count().catch(() => 0);
      if (count) return count;
    }
    return 0;
  }

  private async assertSessionReady(page: Page): Promise<void> {
    const selector = this.site.sessionAttentionSelector;
    if (selector && await page.locator(selector).filter({ visible: true }).count()) {
      throw new ProviderFailure(`${this.id} requires manual browser sign-in`, false, false, {
        reason: "browser_attention_required",
      });
    }
  }

  private async waitForPromptSubmission(
    page: Page,
    input: Locator,
    responseBaseline: BrowserResponseSnapshot,
    userTurnBaseline: number,
  ): Promise<boolean> {
    const deadline = Date.now() + 8_000;
    while (Date.now() < deadline) {
      await this.assertSessionReady(page);
      const value = await this.composerText(input).catch(() => "__detached__");
      if (value !== "__detached__" && !value.trim()) return true;
      if (await this.userTurnCount(page) > userTurnBaseline) return true;
      const response = await this.responseSnapshot(page);
      if (isFreshBrowserResponse(responseBaseline, response)) return true;
      await page.waitForTimeout(250);
    }
    return false;
  }

  private async responseSnapshot(page: Page): Promise<BrowserResponseSnapshot> {
    for (const selector of this.site.responseSelectors ?? []) {
      const items = page.locator(selector);
      const count = await items.count().catch(() => 0);
      if (!count) continue;
      const latest = items.last();
      const footerSelector = this.site.responseFooterSelector;
      const text = footerSelector
        ? await latest.evaluate((element, selector) => {
          const answer = (element as HTMLElement).innerText.trim();
          const footer = element.querySelector<HTMLElement>(selector)?.innerText.trim();
          if (!footer) return answer;
          return answer.endsWith(footer) ? answer.slice(0, -footer.length).trimEnd() : "";
        }, footerSelector).catch(() => "")
        : (await latest.innerText().catch(() => "")).trim();
      if (text) return { count, text };
    }
    return { count: 0, text: "" };
  }

  private async isStreaming(page: Page): Promise<boolean> {
    for (const selector of this.site.stopSelectors ?? []) {
      const items = page.locator(selector);
      for (let index = 0, count = await items.count().catch(() => 0); index < count; index += 1) {
        if (await items.nth(index).isVisible().catch(() => false)) return true;
      }
    }
    return false;
  }

  private async submitWithButton(page: Page): Promise<boolean> {
    const deadline = Date.now() + (this.site.submitWaitMs ?? 0);
    while (true) {
      for (const selector of this.site.submitSelectors ?? []) {
        const items = page.locator(selector);
        for (let index = 0, count = await items.count().catch(() => 0); index < count; index += 1) {
          const item = items.nth(index);
          if (!await item.isVisible().catch(() => false)) continue;
          if (!await item.isEnabled().catch(() => false)) continue;
          await item.click({ timeout: 10_000 });
          return true;
        }
      }
      if (Date.now() >= deadline) return false;
      await page.waitForTimeout(200);
    }
  }
}
