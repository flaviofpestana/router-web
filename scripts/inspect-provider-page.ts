import { chromium } from "playwright-core";

const host = process.argv[2];
if (!host) throw new Error("usage: bun scripts/inspect-provider-page.ts <host-substring>");
const dismissKimi = process.argv.includes("--dismiss-kimi");
const findTextArg = process.argv.find((arg) => arg.startsWith("--find-text="));
const findText = findTextArg?.slice("--find-text=".length);
const ancestryOnly = process.argv.includes("--ancestry-only");
const clickGoogle = process.argv.includes("--click-google");
const clickTextArg = process.argv.find((arg) => arg.startsWith("--click-text="));
const clickText = clickTextArg?.slice("--click-text=".length);
const checkFirst = process.argv.includes("--check-first");
const selectorArg = process.argv.find((arg) => arg.startsWith("--selector="));
const selector = selectorArg?.slice("--selector=".length);

const browser = await chromium.connectOverCDP("http://127.0.0.1:9223", { timeout: 10_000 });
try {
  const page = browser.contexts().flatMap((context) => context.pages()).find((candidate) => candidate.url().includes(host));
  if (!page) throw new Error(`No open tab matched ${host}`);
  if (dismissKimi) {
    const button = page.locator('[data-testid="confirm-dialog-cancel"]').last();
    console.log(JSON.stringify({ dismissVisible: await button.isVisible().catch(() => false) }));
    if (await button.isVisible().catch(() => false)) {
      await button.click({ timeout: 5_000 });
      await page.waitForTimeout(1_000);
      console.log(JSON.stringify({ dismissStillVisible: await button.isVisible().catch(() => false) }));
    }
  }
  console.log(JSON.stringify({ url: page.url(), title: await page.title() }));
  if (clickGoogle) {
    const google = page.getByRole("button", { name: /Continue with Google|Google.*Continue|Continuar com Google|Entrar com Google/i }).last();
    console.log(JSON.stringify({ googleVisible: await google.isVisible().catch(() => false) }));
    if (await google.isVisible().catch(() => false)) {
      await google.evaluate((element) => (element as HTMLElement).click());
      await page.waitForTimeout(2_000);
      console.log(JSON.stringify({ afterClickUrl: page.url(), pages: browser.contexts().flatMap((context) => context.pages()).map((candidate) => ({ title: candidate.url(), url: candidate.url() })) }));
    }
  }
  if (clickText) {
    const target = page.getByText(clickText, { exact: true }).last();
    console.log(JSON.stringify({ clickText, visible: await target.isVisible().catch(() => false) }));
    if (await target.isVisible().catch(() => false)) {
      await target.evaluate((element) => (element as HTMLElement).click());
      await page.waitForTimeout(2_000);
      console.log(JSON.stringify({ afterTextClickUrl: page.url() }));
    }
  }
  if (checkFirst) {
    const checkbox = page.getByRole("checkbox").first();
    console.log(JSON.stringify({ checkboxVisible: await checkbox.isVisible().catch(() => false), checked: await checkbox.getAttribute("data-state").catch(() => null) }));
    if (await checkbox.isVisible().catch(() => false)) {
      await checkbox.evaluate((element) => (element as HTMLElement).click());
      await page.waitForTimeout(500);
      console.log(JSON.stringify({ checkedAfter: await checkbox.getAttribute("data-state").catch(() => null) }));
    }
  }
  if (selector) {
    const items = page.locator(selector);
    const count = await items.count().catch(() => 0);
    const texts: string[] = [];
    for (let index = 0; index < count; index += 1) {
      texts.push((await items.nth(index).innerText().catch(() => "")).slice(0, 2000));
    }
    console.log("SELECTOR", JSON.stringify({ selector, count, texts }, null, 2));
    if (!findText) process.exit(0);
  }
  const body = await page.locator("body").innerText().catch(() => "");
  console.log(body.slice(0, 12_000));
  if (findText) {
    const matches = await page.locator("body *").filter({ hasText: findText }).evaluateAll((elements) =>
      elements.slice(-40).map((element) => ({
        tag: element.tagName,
        text: ((element as HTMLElement).innerText || "").slice(0, 500),
        className: typeof (element as HTMLElement).className === "string" ? (element as HTMLElement).className.slice(0, 300) : "",
        testid: element.getAttribute("data-testid"),
        role: element.getAttribute("role"),
      })),
    );
    console.log("MATCHES", JSON.stringify(matches, null, 2));

    const ancestry = await page.locator("body *").filter({ hasText: findText }).evaluateAll((elements, needle) => {
      const exact = elements
        .filter((element) => ((element as HTMLElement).innerText || "").includes(String(needle)))
        .sort((a, b) => (((a as HTMLElement).innerText || "").length - ((b as HTMLElement).innerText || "").length))[0] as HTMLElement | undefined;
      if (!exact) return [];
      const rows: Array<Record<string, unknown>> = [];
      let current: HTMLElement | null = exact;
      for (let depth = 0; current && depth < 10; depth += 1, current = current.parentElement) {
        rows.push({
          depth,
          tag: current.tagName,
          className: typeof current.className === "string" ? current.className.slice(0, 500) : "",
          testid: current.getAttribute("data-testid"),
          role: current.getAttribute("role"),
          text: (current.innerText || "").slice(0, 1200),
          textLength: (current.innerText || "").length,
        });
      }
      return rows;
    }, findText);
    console.log("ANCESTRY", JSON.stringify(ancestry, null, 2));
    if (ancestryOnly) process.exit(0);
  }
  const controls = await page.locator('button, [role="button"], input, textarea, [contenteditable="true"], [role="textbox"]').evaluateAll((elements) =>
    elements.slice(0, 200).map((element) => {
      const html = element as HTMLElement;
      const style = getComputedStyle(html);
      const rect = html.getBoundingClientRect();
      return {
        tag: element.tagName,
        text: (html.innerText || (element as HTMLInputElement).value || element.getAttribute("aria-label") || element.getAttribute("placeholder") || "").slice(0, 220),
        testid: element.getAttribute("data-testid"),
        role: element.getAttribute("role"),
        disabled: (element as HTMLButtonElement).disabled || element.getAttribute("aria-disabled"),
        visible: style.visibility !== "hidden" && style.display !== "none" && rect.width > 0 && rect.height > 0,
        rect: [Math.round(rect.x), Math.round(rect.y), Math.round(rect.width), Math.round(rect.height)],
        className: typeof html.className === "string" ? html.className.slice(0, 240) : "",
      };
    }),
  );
  console.log(JSON.stringify(controls, null, 2));
} finally {
  await browser.close();
}
