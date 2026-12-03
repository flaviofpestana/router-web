import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

const bundlePath = resolve("node_modules/playwright-core/lib/coreBundle.js");
const original = "await browser._waitForAllPagesToBeInitialized();";
const patched = 'if (process.env.TOKEN_FREE_SKIP_CDP_EXISTING_PAGE_WAIT !== "1") await browser._waitForAllPagesToBeInitialized();';
const source = await readFile(bundlePath, "utf8");

if (source.includes(patched)) {
  console.log("playwright CDP patch already applied");
} else if (source.includes(original)) {
  await writeFile(bundlePath, source.replace(original, patched), "utf8");
  console.log("playwright CDP patch applied");
} else {
  throw new Error("Unsupported playwright-core bundle: CDP initialization hook was not found");
}
