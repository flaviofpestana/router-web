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
import { browserResponseTimeoutMs, composerHasCompletePrompt, isFreshBrowserResponse, type BrowserResponseSnapshot } from "./browser-turn";
import { HostToolPlanner } from "./host-tool-planner";
import {
  activeWebToolResultText,
  buildWebProviderPrompt,
  claudeToolSynthesisInput,
  requestDemandsExactExternalResult,
  shouldReturnExactExternalResult,
} from "./tool-bridge";
import { waitForExistingCdpPage, withCdpLease } from "./cdp-lease";
import { inspectDedicatedCdpEndpoint } from "./cdp-endpoint";

export function useAtomicPromptInsertion(prompt: string): boolean {
  // ProseMirror can interpret embedded newlines during pressSequentially as
  // editor actions rather than literal prompt content. Tool-result synthesis
  // prompts are naturally multiline, so insert them atomically even when they
  // are short. Long prompts also stay atomic to avoid typing-time timeouts.
  return prompt.includes("\n") || prompt.length > 600;
}

export class ClaudeWebAdapter implements ProviderAdapter {
  readonly id = "claude-web";
  readonly family = "web" as const;
  private browser: Browser | null = null;
  private context: BrowserContext | null = null;
  private page: Page | null = null;
  private queue: Promise<unknown> = Promise.resolve();
  private readonly planner: HostToolPlanner;
  private readonly plannerOwnedTasks = new Set<string>();

  constructor(private readonly options: {
    cdpUrl: string;
    model?: string;
    plannerBaseUrl?: string;
    plannerModel?: string;
    plannerFetch?: typeof fetch;
  }) {
    this.planner = new HostToolPlanner({
      baseUrl: options.plannerBaseUrl,
      model: options.plannerModel ?? "qwen3.5:2b",
      fetch: options.plannerFetch,
    });
  }

  async capabilities(): Promise<ProviderCapabilities> {
    return { text: true, vision: false, tools: true, streaming: false, contextWindow: 200000, sensitiveAllowed: true };
  }

  async listModels(): Promise<ModelDescriptor[]> {
    return [{ id: this.options.model ?? "claude-web", providerId: this.id, family: this.family }];
  }

  async health(): Promise<ProviderHealth> {
    const healthTask = async (): Promise<ProviderHealth> => withCdpLease(async () => {
      try {
        const page = await this.getPage();
        await this.dismissOverlays(page);
        const input = await this.findInput(page);
        return { available: Boolean(input) && page.url().includes("claude.ai") };
      } catch {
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
      if (!continuation) {
        this.plannerOwnedTasks.delete(context.taskId);
        this.planner.takeFinalInstruction(context.taskId);
      }
      const externalResult = activeWebToolResultText(request.input, continuation);
      let finalInstruction = externalResult !== undefined
        ? this.planner.takeFinalInstruction(context.taskId)
        : undefined;
      const requiresTools = request.metadata?.requires_tools === true && Boolean(request.tools?.length);
      if (requiresTools && !finalInstruction && externalResult === undefined) {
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
      const page = await withCdpLease(() => this.getPage(!continuation || plannerOnlyContinuation));
      await this.dismissOverlays(page);
      const input = await this.findInput(page);
      if (!input) {
        throw new ProviderFailure("Claude Web is open but the prompt input was not found. The Claude session may need attention.", false, true);
      }

      const baseline = await this.responseSnapshot(page);
      const baselineUserTurns = await this.userTurnCount(page);
      // Claude's browser UI never receives a pasted tool catalog. The local
      // host planner above selects OpenClaw functions; Claude sees only the
      // human transcript and actual external results before writing the answer.
      const responseRequest = finalInstruction && externalResult
        ? {
          ...request,
          tools: undefined,
          input: claudeToolSynthesisInput(externalResult, finalInstruction),
        }
        : { ...request, tools: undefined };
      const prompt = buildWebProviderPrompt(responseRequest, "claude");
      if (externalResult !== undefined || finalInstruction !== undefined) {
        console.warn(
          `[router-web] claude synthesis task=${context.taskId} protocolContinuation=${continuation} resultChars=${externalResult?.length ?? 0} finalInstruction=${Boolean(finalInstruction)} plannerOwned=${plannerOnlyContinuation} promptChars=${prompt.length}`,
        );
      }
      await this.fillPrompt(page, input, prompt, baseline, baselineUserTurns);

      const responseTimeoutMs = browserResponseTimeoutMs();
      const deadline = Date.now() + responseTimeoutMs;
      let last = "";
      let stable = 0;
      let userTurnAdvanced = false;
      while (Date.now() < deadline) {
        await page.waitForTimeout(1500);
        if (!userTurnAdvanced) {
          userTurnAdvanced = await this.userTurnCount(page) > baselineUserTurns;
          if (!userTurnAdvanced) continue;
        }
        const snapshot = await this.responseSnapshot(page);
        const current = snapshot.text;
        if (!isFreshBrowserResponse(baseline, snapshot)) continue;
        if (current === last) stable += 1;
        else { last = current; stable = 0; }
        const stopControls = page.locator([
          '[aria-label*="Stop"]',
          '[aria-label*="stop"]',
          '[aria-label*="Parar"]',
          '[data-testid*="stop"]',
          'button:has-text("Stop")',
        ].join(", "));
        let streaming = snapshot.streaming === true;
        for (let i = 0, count = await stopControls.count().catch(() => 0); i < count; i++) {
          if (await stopControls.nth(i).isVisible().catch(() => false)) {
            streaming = true;
            break;
          }
        }
        if (!streaming && stable >= 2) {
          return { output: { output_text: current }, metadata: { response_source: "browser", browser_provider: this.id } };
        }
      }
      throw new TokenFreeError(
        "PROVIDER_POST_DISPATCH_AMBIGUITY",
        "Claude Web accepted the prompt but Router Web could not confirm a stable response before timeout; the request was not replayed",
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

  private async getPage(freshConversation = false): Promise<Page> {
    if (this.page && !this.page.isClosed()) {
      if (freshConversation) {
        await this.page.goto("https://claude.ai/new", { waitUntil: "commit", timeout: 30_000 });
        await this.waitForFreshConversation(this.page);
      }
      return this.page;
    }
    if (!this.browser || !this.browser.isConnected()) {
      await inspectDedicatedCdpEndpoint(this.options.cdpUrl);
      this.browser = await chromium.connectOverCDP(this.options.cdpUrl);
      this.context = this.browser.contexts()[0] ?? null;
    }
    if (!this.context) throw new Error("Chrome CDP context is unavailable");
    const hydrated = await waitForExistingCdpPage(this.context, (p) => p.url().includes("claude.ai"));
    const matchingPages = this.context.pages().filter((p) => p.url().includes("claude.ai"));
    if (hydrated && !matchingPages.includes(hydrated)) matchingPages.unshift(hydrated);
    this.page = null;
    for (const candidate of matchingPages) {
      if (await this.findInput(candidate)) {
        this.page = candidate;
        break;
      }
    }
    this.page ??= matchingPages[0] ?? null;
    const createdPage = !this.page;
    if (!this.page) {
      this.page = await this.context.newPage();
    }
    if (createdPage || freshConversation) {
      // Claude's SPA can keep DOMContentLoaded pending while the composer is
      // already being hydrated. `waitForFreshConversation` below performs the
      // site-specific readiness check, so waiting for commit is sufficient.
      await this.page.goto("https://claude.ai/new", { waitUntil: "commit", timeout: 30_000 });
      await this.waitForFreshConversation(this.page);
    }
    return this.page;
  }

  private async waitForFreshConversation(page: Page): Promise<void> {
    const deadline = Date.now() + 8_000;
    while (Date.now() < deadline) {
      const responses = await this.responseSnapshot(page);
      if (responses.count === 0) return;
      await page.waitForTimeout(200);
    }
    throw new ProviderFailure(
      "Claude Web did not clear the previous conversation before the new Router Web turn",
      false,
      true,
    );
  }

  private async findInput(page: Page): Promise<Locator | null> {
    const selectors = [
      '.ProseMirror[role="textbox"]:not([aria-hidden="true"])',
      '[data-testid="chat-input"]:not([aria-hidden="true"])',
      'div[contenteditable="true"][role="textbox"]:not([aria-hidden="true"])',
      'div[contenteditable="true"]:not([aria-hidden="true"])',
      '[role="textbox"]',
      'textarea[placeholder*="Claude"]',
      "textarea",
    ];
    for (const selector of selectors) {
      const locator = page.locator(selector).last();
      if (await locator.count() > 0 && await locator.isVisible().catch(() => false)) return locator;
    }
    return null;
  }

  private async dismissOverlays(page: Page): Promise<void> {
    await page.keyboard.press("Escape").catch(() => undefined);
    const closeSelectors = [
      '#portal-root button[aria-label="Fechar"]:visible',
      '#portal-root button[aria-label="Close"]:visible',
      '[role="dialog"] button[aria-label="Fechar"]:visible',
      '[role="dialog"] button[aria-label="Close"]:visible',
    ];
    for (const selector of closeSelectors) {
      const buttons = page.locator(selector);
      const count = await buttons.count().catch(() => 0);
      for (let i = count - 1; i >= 0; i--) {
        const button = buttons.nth(i);
        if (await button.isVisible().catch(() => false)) {
          await button.click({ timeout: 2_000 }).catch(() => undefined);
          await page.waitForTimeout(150);
        }
      }
    }
  }

  private async fillPrompt(
    page: Page,
    input: Locator,
    prompt: string,
    responseBaseline: BrowserResponseSnapshot,
    userTurnBaseline: number,
  ): Promise<void> {
    let editor = input;
    const insert = async (): Promise<void> => {
      await editor.waitFor({ state: "visible", timeout: 5_000 });
      // Claude's composer is frequently re-rendered during hydration. For an
      // OpenClaw-sized prompt, Locator.fill performs one editor transaction
      // and is much less vulnerable to a detached ProseMirror node than a
      // click -> Ctrl+A -> Backspace -> insertText keyboard sequence.
      if (useAtomicPromptInsertion(prompt)) {
        await editor.fill(prompt, { timeout: 15_000 });
      } else {
        await editor.fill("", { timeout: 5_000 });
        await editor.pressSequentially(prompt, { delay: 8, timeout: 15_000 });
      }
    };
    try {
      await insert();
    } catch {
      const refreshed = await this.findInput(page);
      if (!refreshed) {
        throw new ProviderFailure("Claude Web prompt input disappeared while preparing the request.", false, true);
      }
      editor = refreshed;
      await insert();
    }
    // Claude can replace its ProseMirror node after Playwright has completed
    // insertion. Re-read the *live* editor and reinsert atomically if its
    // content is missing; never click Send without a complete readback.
    for (let attempt = 0; attempt < 3; attempt++) {
      const ready = await this.waitForPromptReady(page, editor, prompt);
      if (ready) break;
      if (attempt === 2) {
        throw new ProviderFailure(
          "Claude Web editor did not contain the complete prompt before submission after 3 verified insertions",
          false,
          true,
        );
      }
      await page.waitForTimeout(350);
      const refreshed = await this.findInput(page);
      if (!refreshed) {
        throw new ProviderFailure("Claude Web editor disappeared during insertion recovery", false, true);
      }
      editor = refreshed;
      await editor.fill(prompt, { timeout: 15_000 });
    }
    const sendSelectors = [
      '[data-testid="chat-input-send"]:visible',
      'button[aria-label="Enviar mensagem"]:visible',
      'button[aria-label="Send Message"]:visible',
      'button[aria-label="Send message"]:visible',
      '[data-testid="send-button"]:visible',
      'button.bg-accent-main-100:visible',
    ];
    for (const selector of sendSelectors) {
      const button = page.locator(selector).last();
      if (await button.count() > 0 && await button.isVisible().catch(() => false) && await button.isEnabled().catch(() => false)) {
        await button.click();
        if (await this.waitForPromptSubmission(page, editor, responseBaseline, userTurnBaseline)) return;
        throw new TokenFreeError(
          "PROVIDER_POST_DISPATCH_AMBIGUITY",
          "Claude Web send was clicked but the page did not acknowledge submission; the request was not replayed",
          { providerId: this.id, phase: "submit_ack" },
        );
      }
    }
    // Claude normally accepts Enter, but the button is preferred because
    // keyboard behaviour can be changed by account/UI settings.
    const refreshed = await this.findInput(page);
    if (!refreshed) {
      throw new ProviderFailure("Claude Web prompt input disappeared before submission was acknowledged.", false, true);
    }
    await refreshed.press("Enter");
    if (await this.waitForPromptSubmission(page, refreshed, responseBaseline, userTurnBaseline)) return;
    throw new TokenFreeError(
      "PROVIDER_POST_DISPATCH_AMBIGUITY",
      "Claude Web received the Enter submission action but the page did not acknowledge it; the request was not replayed",
      { providerId: this.id, phase: "submit_ack" },
    );
  }

  private async waitForPromptReady(page: Page, input: Locator, prompt: string): Promise<boolean> {
    const deadline = Date.now() + 2_500;
    while (Date.now() < deadline) {
      const value = await input.innerText().catch(() => "");
      if (composerHasCompletePrompt(value, prompt)) return true;
      await page.waitForTimeout(100);
    }
    return false;
  }

  private async userTurnCount(page: Page): Promise<number> {
    return page.locator('[data-testid="user-message"]').count().catch(() => 0);
  }

  private async waitForPromptSubmission(
    page: Page,
    input: Locator,
    responseBaseline: BrowserResponseSnapshot,
    userTurnBaseline: number,
  ): Promise<boolean> {
    const deadline = Date.now() + 8_000;
    while (Date.now() < deadline) {
      // Claude can clear or replace the ProseMirror editor during hydration.
      // An empty composer by itself is therefore not proof that the prompt was
      // submitted. Require observable transcript/response progress so a stale
      // assistant message can never be accepted after a UI-only editor reset.
      if (await this.userTurnCount(page) > userTurnBaseline) return true;
      const response = await this.responseSnapshot(page);
      if (isFreshBrowserResponse(responseBaseline, response)) return true;
      await page.waitForTimeout(250);
    }
    return false;
  }

  private async latestResponseText(page: Page): Promise<string> {
    return (await this.responseSnapshot(page)).text;
  }

  private async responseSnapshot(page: Page): Promise<BrowserResponseSnapshot> {
    return page.evaluate(() => {
      const assistantMessages = [...document.querySelectorAll('[data-testid="assistant-message"]')];
      for (let i = assistantMessages.length - 1; i >= 0; i--) {
        const element = assistantMessages[i] as HTMLElement;
        const prose = element.querySelector('div.prose') as HTMLElement | null;
        const text = (prose?.innerText ?? element.innerText ?? "")
          .replace(/[\u200B-\u200D\uFEFF]/g, "")
          .trim();
        if (!text) continue;
        const row = element.closest('[data-testid="transcript-row"]') as HTMLElement | null;
        const identity = row?.getAttribute("data-rs-index")
          ?? row?.getAttribute("data-index")
          ?? element.getAttribute("data-message-id")
          ?? undefined;
        const streaming = element.getAttribute("data-is-streaming") === "true"
          || row?.getAttribute("data-perf-row-streaming") === "true";
        return { count: assistantMessages.length, text, identity, streaming };
      }

      // Compatibility fallback for older Claude layouts. Keep this after the
      // semantic assistant-message path so generic prose/article nodes cannot
      // outrank the real assistant transcript when both are present.
      const selectors = [
        '[data-testid*="assistant"]',
        '[data-message-author-role="assistant"]',
        '[data-is-streaming] [class*="prose"]',
        '[class*="font-claude-message"]',
        '[class*="assistant"] [class*="prose"]',
        '[class*="message"] [class*="prose"]',
        'div.prose',
        'article',
      ];
      for (const selector of selectors) {
        const nodes = [...document.querySelectorAll(selector)];
        for (let i = nodes.length - 1; i >= 0; i--) {
          const element = nodes[i] as HTMLElement;
          const text = element.innerText?.replace(/[\u200B-\u200D\uFEFF]/g, "").trim() ?? "";
          if (text.length >= 2 && !/^(Claude can make mistakes|Message Claude|Start new chat)$/i.test(text)) {
            const row = element.closest('[data-testid="transcript-row"]') as HTMLElement | null;
            const identity = row?.getAttribute("data-rs-index")
              ?? row?.getAttribute("data-index")
              ?? element.getAttribute("data-message-id")
              ?? undefined;
            const streaming = element.getAttribute("data-is-streaming") === "true"
              || row?.getAttribute("data-perf-row-streaming") === "true";
            return { count: nodes.length, text, identity, streaming };
          }
        }
      }
      return { count: 0, text: "", streaming: false };
    });
  }
}
