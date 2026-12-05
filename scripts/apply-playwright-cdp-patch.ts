import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

async function patch(file: string, replacements: ReadonlyArray<readonly [string, string]>): Promise<void> {
  const path = resolve(file);
  const original = await readFile(path, "utf8");
  let updated = original;
  for (const [before, after] of replacements) {
    if (updated.includes(after)) continue;
    if (!updated.includes(before)) throw new Error("Release dependency patch could not be applied: " + file);
    updated = updated.replace(before, after);
  }
  if (updated !== original) await writeFile(path, updated, "utf8");
}

await patch("node_modules/playwright-core/lib/coreBundle.js", [
  ['await browser._waitForAllPagesToBeInitialized();',
    'if (process.env.TOKEN_FREE_SKIP_CDP_EXISTING_PAGE_WAIT !== "1") await browser._waitForAllPagesToBeInitialized();'],
  ['require(import_path9.default.join(packageRoot, "package.json"))', 'require("../package.json")'],
  ['require(import_path20.default.join(packageRoot, "browsers.json"))', 'require("../browsers.json")'],
]);
console.log("Playwright CDP and standalone asset hooks ready.");


await writeFile(resolve("node_modules/tiktoken/router-web-wasm.mjs"), [
  'import filename from "./tiktoken_bg.wasm" with { type: "file" };',
  "export { filename };",
  "",
].join("\n"), "utf8");
await patch("node_modules/tiktoken/tiktoken.cjs", [
  ['candidates.unshift(path.join(__dirname, "./tiktoken_bg.wasm"));',
    'candidates.unshift(require("./router-web-wasm.mjs").filename);'],
]);
