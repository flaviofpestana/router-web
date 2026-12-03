import type { BrowserContext, Page } from "playwright-core";

let cdpTail: Promise<void> = Promise.resolve();

/** Chrome's browser-wide CDP target discovery is serialized across Web adapters. */
export async function withCdpLease<T>(action: () => Promise<T>): Promise<T> {
  const previous = cdpTail;
  let release!: () => void;
  cdpTail = new Promise<void>((resolve) => { release = resolve; });
  await previous;
  try {
    return await action();
  } finally {
    release();
  }
}

/**
 * Existing Chrome targets can appear in Playwright a short time after
 * connectOverCDP resolves. Wait for the already-open tab instead of treating
 * that hydration delay as if the user had closed the provider page.
 */
export async function waitForExistingCdpPage(
  context: BrowserContext,
  matches: (page: Page) => boolean,
  timeoutMs = 5_000,
): Promise<Page | null> {
  const deadline = Date.now() + timeoutMs;
  do {
    const page = context.pages().find((candidate) => !candidate.isClosed() && matches(candidate));
    if (page) return page;
    await new Promise((resolve) => setTimeout(resolve, 200));
  } while (Date.now() < deadline);
  return null;
}
