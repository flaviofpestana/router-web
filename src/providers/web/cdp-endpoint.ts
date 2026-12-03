export type DedicatedCdpInspection = {
  pageTargetCount: number;
  pageUrls: string[];
};

type CdpVersion = {
  Browser?: unknown;
  webSocketDebuggerUrl?: unknown;
};

type CdpTarget = {
  type?: unknown;
  url?: unknown;
};

type CdpEndpointOptions = {
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
};

function endpointUrl(cdpUrl: string, path: string): string {
  const base = new URL(cdpUrl);
  if (base.protocol !== "http:" && base.protocol !== "https:") {
    throw new Error("Dedicated Chrome CDP endpoint is invalid; refusing to attach to an unverified browser");
  }
  return new URL(path, base).toString();
}

async function readJson(
  url: string,
  fetchImpl: typeof fetch,
  timeoutMs: number,
): Promise<unknown> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl(url, { signal: controller.signal });
    if (!response.ok) throw new Error("CDP endpoint rejected the request");
    return await response.json();
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Verifies that Router Web is attaching to a responsive Chrome DevTools
 * endpoint before Playwright can inspect or reuse any browser page. The
 * returned page URLs stay in memory only; callers must never log them.
 */
export async function inspectDedicatedCdpEndpoint(
  cdpUrl: string,
  options: CdpEndpointOptions = {},
): Promise<DedicatedCdpInspection> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? 2_500;
  let version: CdpVersion;
  let targets: CdpTarget[];
  try {
    version = await readJson(endpointUrl(cdpUrl, "/json/version"), fetchImpl, timeoutMs) as CdpVersion;
  } catch {
    throw new Error("Dedicated Chrome CDP endpoint is unavailable; refusing to attach to an unverified browser");
  }
  if (typeof version.Browser !== "string" || typeof version.webSocketDebuggerUrl !== "string") {
    throw new Error("Dedicated Chrome CDP endpoint is invalid; refusing to attach to an unverified browser");
  }
  try {
    targets = await readJson(endpointUrl(cdpUrl, "/json/list"), fetchImpl, timeoutMs) as CdpTarget[];
  } catch {
    throw new Error("Dedicated Chrome CDP target list is invalid; refusing to attach to an ambiguous browser");
  }
  if (!Array.isArray(targets)) {
    throw new Error("Dedicated Chrome CDP target list is invalid; refusing to attach to an ambiguous browser");
  }
  const pageUrls = targets
    .filter((target) => target.type === "page" && typeof target.url === "string")
    .map((target) => target.url as string);
  return { pageTargetCount: pageUrls.length, pageUrls };
}

/** Returns an existing page only when its URL belongs to the exact provider host. */
export function selectVerifiedProviderTarget(pageUrls: readonly string[], host: string): string | null {
  for (const pageUrl of pageUrls) {
    try {
      if (new URL(pageUrl).hostname === host) return pageUrl;
    } catch {
      // Non-URL CDP targets (for example, about:blank) are never reused.
    }
  }
  return null;
}
