// Router Web's own runtime home. Prefer the dedicated Téo Chrome when a CDP
// endpoint is configured; otherwise fall back to the managed-browser mode.
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { basename, isAbsolute, join, resolve } from "node:path";
import { homedir } from "node:os";
import { defaultChromeExecutable, defaultConfig, loadConfig, saveConfig } from "../vendor/codex-chatgpt-web/src/config";
import { loginToChatGpt } from "../vendor/codex-chatgpt-web/src/browser-login";
import { startServer } from "../vendor/codex-chatgpt-web/src/server";

import { parseEnv } from "node:util";

const dotfile = join(process.cwd(), ".env");
if (existsSync(dotfile)) {
  for (const [key, value] of Object.entries(parseEnv(readFileSync(dotfile, "utf8")))) process.env[key] ??= value;
}

function env(primary: string, legacy: string): string | undefined {
  return process.env[primary]?.trim() || process.env[legacy]?.trim() || undefined;
}

function expandHome(path: string): string {
  if (path === "~") return homedir();
  if (path.startsWith("~/") || path.startsWith("~\\")) return join(homedir(), path.slice(2));
  return isAbsolute(path) ? path : resolve(path);
}

const root = expandHome(
  env("ROUTER_WEB_CHATGPT_WEB_HOME", "TOKEN_FREE_CHATGPT_WEB_HOME")
    ?? join(homedir(), ".router-web", "chatgpt-web"),
);
const bridgePort = Number(env("ROUTER_WEB_CHATGPT_BRIDGE_PORT", "TOKEN_FREE_CHATGPT_BRIDGE_PORT") ?? "17846");
const browserCdpUrl = env("ROUTER_WEB_CDP_URL", "TOKEN_FREE_CDP_URL");
if (!Number.isInteger(bridgePort) || bridgePort < 1 || bridgePort > 65535) {
  throw new Error(`Invalid Router Web ChatGPT bridge port: ${String(bridgePort)}`);
}
process.env.CODEX_CHATGPT_WEB_HOME = root;
delete process.env.CODEX_CHATGPT_WEB_LAUNCHER;
mkdirSync(root, { recursive: true });
const configPath = join(root, "config.json");
const checkOnly = process.argv.includes("--check");

// A clean-install portability check may intentionally run from an ephemeral
// directory. Upstream correctly refuses to persist an ephemeral runtimeCommand,
// so report the prospective state without creating a config until login/start.
if (checkOnly && !existsSync(configPath)) {
  const chromeExecutablePath = defaultChromeExecutable();
  console.log(JSON.stringify({
    runtime: process.execPath,
    home: root,
    browserHost: browserCdpUrl ? "attached-chrome" : "managed-chrome",
    ...(browserCdpUrl ? { browserCdpUrl } : {}),
    port: bridgePort,
    loginReady: Boolean(browserCdpUrl),
    chromeAvailable: existsSync(chromeExecutablePath),
    dependsOnDesktopLauncher: false,
    configCreated: false,
  }));
  process.exit(0);
}

if (!existsSync(configPath)) {
  const config = defaultConfig("browser-only");
  config.port = bridgePort;
  config.runtimeCommand = /^bun(?:\.exe)?$/i.test(basename(process.execPath))
    ? [process.execPath, import.meta.path] : [process.execPath];
  if (browserCdpUrl) {
    config.browserHost = "attached-chrome";
    config.browserCdpUrl = browserCdpUrl;
  }
  saveConfig(config);
}
const config = loadConfig();
let configChanged = false;
if (config.port !== bridgePort) {
  config.port = bridgePort;
  configChanged = true;
}
if (browserCdpUrl) {
  if (config.browserHost !== "attached-chrome" || config.browserCdpUrl !== browserCdpUrl || config.browserHostDescriptorPath) {
    config.browserHost = "attached-chrome";
    config.browserCdpUrl = browserCdpUrl;
    delete config.browserHostDescriptorPath;
    configChanged = true;
  }
} else if (config.browserHost !== "managed-chrome" || config.browserHostDescriptorPath || config.browserCdpUrl) {
  config.browserHost = "managed-chrome";
  delete config.browserCdpUrl;
  delete config.browserHostDescriptorPath;
  configChanged = true;
}
if (configChanged) saveConfig(config);
if (process.argv.includes("--login")) {
  const result = await loginToChatGpt(config);
  config.solAvailable = result.solAvailable;
  config.extraHighAvailable = result.extraHighAvailable;
  config.proAvailable = result.proAvailable;
  saveConfig(config);
  console.log("Router Web: independent ChatGPT browser login verified.");
} else if (checkOnly) {
  console.log(JSON.stringify({
    runtime: process.execPath, home: root, browserHost: config.browserHost, port: config.port,
    ...(config.browserCdpUrl ? { browserCdpUrl: config.browserCdpUrl } : {}),
    loginReady: config.browserHost === "attached-chrome"
      ? Boolean(config.browserCdpUrl)
      : existsSync(config.storageStatePath) && existsSync(config.storageStatePath + ".verified.json"),
    chromeAvailable: existsSync(config.chromeExecutablePath),
    dependsOnDesktopLauncher: false,
    configCreated: true,
  }));
} else {
  if (config.browserHost === "managed-chrome"
    && (!existsSync(config.storageStatePath) || !existsSync(config.storageStatePath + ".verified.json"))) {
    throw new Error("Router Web needs its own ChatGPT sign-in. Run start-standalone-web.ps1 -Login.");
  }
  const server = startServer(config);
  console.log(`Router Web ChatGPT bridge listening on http://${config.host}:${server.port}`);
  await new Promise(() => {});
}
