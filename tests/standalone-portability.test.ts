import { expect, test } from "bun:test";
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";

const project = join(import.meta.dir, "..");

test("standalone ChatGPT entry uses bundled upstream source", () => {
  const source = readFileSync(join(project, "scripts", "standalone-web.ts"), "utf8");
  expect(source).toContain("../vendor/codex-chatgpt-web/src/server");
  expect(source).not.toContain(".worktrees");
  expect(source).not.toContain("../../codex-chatgpt-web");
  expect(existsSync(join(project, "vendor", "codex-chatgpt-web", "LICENSE"))).toBe(true);
});

test("portable standalone launcher is eligible for version control", () => {
  const ignores = readFileSync(join(project, ".gitignore"), "utf8");
  expect(ignores).not.toContain("/scripts/standalone-web.ts");
  expect(ignores).not.toContain("/scripts/start-standalone-web.ps1");
  expect(ignores).not.toContain("/scripts/start-web-bridge.ps1");
  expect(existsSync(join(project, "scripts", "start-standalone-web.ps1"))).toBe(true);
});

test("portable watchdog starts the in-repo standalone bridge and shares the core port", () => {
  const watchdog = readFileSync(join(project, "scripts", "start-web-bridge.ps1"), "utf8");
  const standalone = readFileSync(join(project, "scripts", "standalone-web.ts"), "utf8");
  const service = readFileSync(join(project, "src", "service", "server.ts"), "utf8");

  expect(watchdog).toContain('Join-Path $PSScriptRoot "standalone-web.ts"');
  expect(watchdog).toContain('Join-Path $PSScriptRoot "start-standalone-web.ps1"');
  expect(watchdog).not.toContain("codex-chatgpt-web\\.worktrees");
  expect(watchdog).not.toContain("run-router-web-bridge.ts");
  expect(standalone).toContain('ROUTER_WEB_CHATGPT_BRIDGE_PORT');
  expect(standalone).toContain('"17846"');
  expect(standalone).toContain('"attached-chrome"');
  expect(standalone).toContain('ROUTER_WEB_CDP_URL');
  expect(watchdog).toContain('TOKEN_FREE_SKIP_CDP_EXISTING_PAGE_WAIT');
  expect(service).toContain('http://127.0.0.1:17846/openclaw/v1');
});

test("dedicated Chrome starter never writes its profile path to logs", () => {
  const relativePath = "scripts/start-zero-token-browser.ps1";
  const ignores = readFileSync(join(project, ".gitignore"), "utf8");
  expect(ignores.split(/\r?\n/)).toContain(`/${relativePath}`);

  const starterPath = join(project, relativePath);
  if (!existsSync(starterPath)) return;

  const starter = readFileSync(starterPath, "utf8");

  expect(starter).not.toContain("profile=$profile");
});
