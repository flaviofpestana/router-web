export interface BrowserResponseSnapshot {
  count: number;
  text: string;
  identity?: string;
  streaming?: boolean;
}

export function browserResponseTimeoutMs(defaultMs = 300_000): number {
  const raw = Number(process.env.ROUTER_WEB_BROWSER_RESPONSE_TIMEOUT_MS ?? defaultMs);
  if (!Number.isFinite(raw)) return defaultMs;
  return Math.min(600_000, Math.max(30_000, Math.trunc(raw)));
}

/**
 * Tool-result synthesis is a separate browser turn. It may legitimately take
 * longer than the initial answer, but must stay bounded so a stalled provider
 * cannot hold its serialized queue forever.
 */
export function browserToolContinuationTimeoutMs(): number {
  const raw = Number(process.env.ROUTER_WEB_TOOL_CONTINUATION_TIMEOUT_MS ?? "600000");
  if (!Number.isFinite(raw)) return 600_000;
  return Math.min(1_200_000, Math.max(60_000, Math.trunc(raw)));
}

export function normalizeComposerText(value: string): string {
  return value
    .replace(/\r\n?/g, "\n")
    .replace(/[\u200B-\u200D\uFEFF]/g, "")
    .trim();
}

export function composerHasCompletePrompt(value: string, prompt: string): boolean {
  // Rich editors such as Gemini's Quill serialize line breaks as separate
  // paragraphs. innerText can therefore contain extra blank lines while
  // textContent can contain no separator at all. Compare the exact
  // non-whitespace character stream so we still detect truncation or altered
  // prompt content without depending on the editor's paragraph rendering.
  const compact = (text: string): string => normalizeComposerText(text).replace(/\s+/g, "");
  return compact(value) === compact(prompt);
}

export function isFreshBrowserResponse(
  baseline: BrowserResponseSnapshot,
  current: BrowserResponseSnapshot,
): boolean {
  if (!current.text.trim() || current.count <= 0) return false;
  if (baseline.count === 0) return true;
  if (baseline.text !== current.text) return true;
  if (baseline.identity && current.identity && baseline.identity !== current.identity) return true;
  return current.count > baseline.count;
}
