import { randomUUID } from "node:crypto";
import { existsSync, lstatSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join } from "node:path";
import { EXTRA_WEB_MODELS } from "../providers/web/extra-web-catalog";
import { ROUTER_WEB_MODELS } from "../service/models";

const targets = ["openclaw", "claude-code", "codex", "mcp"] as const;
type Target = typeof targets[number];
const base = "http://127.0.0.1:17844";
const markedBlock = /(?:^|\n)# BEGIN ROUTER WEB\n[\s\S]*?\n# END ROUTER WEB(?=\n|$)/;
type InstallOptions = {
  target: Target;
  dryRun: boolean;
  path?: string;
  launcher?: [string, ...string[]];
  validateOpenClaw?: (path: string) => boolean;
  codexSupportsOverride?: () => boolean;
};

export function parseInstallArgs(args: string[]): { target: Target; dryRun: boolean } {
  const [target, ...flags] = args;
  if (!targets.includes(target as Target) || flags.length > 1 || flags.some(flag => flag !== "--dry-run")) {
    throw new Error("Usage: router-web install <openclaw|claude-code|codex|mcp> [--dry-run]");
  }
  return { target: target as Target, dryRun: flags.length === 1 };
}

function record(value: unknown): Record<string, unknown> {
  if (value === undefined) return {};
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Expected a JSON object in client settings.");
  return value as Record<string, unknown>;
}

function openClawSettings(config: Record<string, unknown>): Record<string, unknown> {
  const models = record(config.models);
  const providers = record(models.providers);
  const previous = record(providers["router-web"]);
  const modelsBefore = Array.isArray(previous.models) ? previous.models : [];
  const existing = new Map(modelsBefore.map(entry => [record(entry).id, record(entry)]));
  const agents = record(config.agents);
  const defaults = record(agents.defaults);
  const allowedModels = { ...record(defaults.models) };
  const ids = new Set<string>(ROUTER_WEB_MODELS.map(model => "router-web/" + model.id));
  for (const id of Object.keys(allowedModels)) {
    if (id.startsWith("router-web/") && !ids.has(id)) delete allowedModels[id];
  }
  for (const id of ids) allowedModels[id] ??= {};
  providers["router-web"] = {
    ...previous, api: "openai-responses", baseUrl: base + "/openclaw/v1",
    apiKey: previous.apiKey ?? "router-web-local",
    models: ROUTER_WEB_MODELS.map(model => ({
      contextWindow: model.id === "llama-cpp" ? 4096 : EXTRA_WEB_MODELS.some(entry => entry.id === model.id) ? 16_000 : 128_000,
      maxTokens: model.id === "llama-cpp" ? 1024 : 4096,
      ...existing.get(model.id),
      id: model.id,
      name: existing.get(model.id)?.name ?? model.displayName,
      api: "openai-responses", baseUrl: base + "/openclaw/v1",
      compat: { ...record(existing.get(model.id)?.compat), supportsTools: model.id !== "llama-cpp" },
    })),
  };
  return {
    ...config, models: { ...models, providers },
    agents: {
      ...agents,
      defaults: { ...defaults, model: defaults.model ?? { primary: "router-web/auto" },
        models: allowedModels, compaction: { mode: "safeguard", ...record(defaults.compaction) } },
    },
  };
}

function codexSupportsOverride(): boolean {
  const binary = Bun.which("codex");
  if (!binary) return false;
  const invocation = (args: string[]) => Bun.spawnSync({
    cmd: [binary, ...args], stdout: "pipe", stderr: "pipe", timeout: 10_000,
  });
  const help = invocation(["--help"]);
  if (help.exitCode !== 0 || !new TextDecoder().decode(help.stdout).includes(".config.toml")) return false;
  const inspect = (baseUrl: string) => invocation([
    "-c", 'model_provider="router-web-probe"',
    "-c", 'model_providers.router-web-probe.name="Router Web Probe"',
    "-c", "model_providers.router-web-probe.base_url=" + baseUrl,
    "-c", 'model_providers.router-web-probe.wire_api="responses"',
    "-c", 'model="auto"', "debug", "prompt-input",
  ]);
  const positive = inspect(JSON.stringify(base + "/v1"));
  const negative = inspect("42");
  return positive.exitCode === 0 && negative.exitCode !== 0
    && /base_url/.test(new TextDecoder().decode(negative.stderr));
}

function codexProfile(previous: string): string {
  const unmanaged = previous.replace(markedBlock, "").trim();
  if (unmanaged) throw new Error("The Router Web Codex profile contains unmanaged settings. Use a dedicated profile.");
  return [
    "# BEGIN ROUTER WEB",
    'model = "auto"', 'model_provider = "router-web"', "",
    "[model_providers.router-web]", 'name = "Router Web"',
    'base_url = "' + base + '/v1"', 'wire_api = "responses"',
    "requires_openai_auth = false", "# END ROUTER WEB", "",
  ].join("\n");
}

function validateOpenClaw(path: string): boolean {
  const binary = Bun.which("openclaw");
  if (!binary) return false;
  return Bun.spawnSync({
    cmd: [binary, "config", "validate"], env: { ...process.env, OPENCLAW_CONFIG_PATH: path },
    stdout: "ignore", stderr: "ignore", timeout: 20_000,
  }).exitCode === 0;
}

function defaultPath(target: Target): string {
  if (target === "openclaw") {
    return process.env.OPENCLAW_CONFIG_PATH ?? join(homedir(), ".openclaw", "openclaw.json");
  }
  if (target === "codex") return join(process.env.CODEX_HOME ?? join(homedir(), ".codex"), "router-web.config.toml");
  const home = process.env.LOCALAPPDATA && process.platform === "win32"
    ? join(process.env.LOCALAPPDATA, "RouterWeb") : join(homedir(), ".local", "share", "router-web");
  return join(home, target === "mcp" ? "mcp.json" : "claude-code.settings.json");
}

export async function installClient(options: InstallOptions): Promise<{ path: string; changed: boolean; backup?: string }> {
  const path = options.path ?? defaultPath(options.target);
  if (existsSync(path) && !lstatSync(path).isFile()) throw new Error("Client configuration must be a regular file.");
  const hadFile = existsSync(path);
  const previous = hadFile ? readFileSync(path, "utf8") : "";
  let content: string;
  if (options.target === "codex") {
    if (!(options.codexSupportsOverride ?? codexSupportsOverride)()) {
      throw new Error("Codex custom base_url and named profile support could not be verified. Upgrade Codex and retry.");
    }
    content = codexProfile(previous);
  } else {
    const config = record(previous.trim() ? JSON.parse(previous) : undefined);
    let next: Record<string, unknown>;
    if (options.target === "openclaw") next = openClawSettings(config);
    else if (options.target === "claude-code") {
      next = { ...config, env: { ...record(config.env), ANTHROPIC_BASE_URL: base, ANTHROPIC_MODEL: "auto" } };
    } else {
      const [command, ...args] = options.launcher ?? [process.execPath, "mcp"];
      next = { ...config, mcpServers: { ...record(config.mcpServers), "router-web": { command, args } } };
    }
    content = JSON.stringify(next, null, 2) + "\n";
  }
  if (content === previous || options.dryRun) return { path, changed: content !== previous };

  mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  const temp = join(dirname(path), "." + randomUUID() + "-" + basename(path));
  let backup: string | undefined;
  try {
    writeFileSync(temp, content, { flag: "wx", mode: 0o600 });
    if (options.target === "openclaw" && !(options.validateOpenClaw ?? validateOpenClaw)(temp)) {
      throw new Error("OpenClaw is unavailable or rejected the proposed config. Use the CLI on the OpenClaw host.");
    }
    if (existsSync(path) !== hadFile || (hadFile && readFileSync(path, "utf8") !== previous)) {
      throw new Error("Client configuration changed during validation. Retry the install.");
    }
    if (hadFile) {
      backup = path + "." + new Date().toISOString().replaceAll(":", "-") + ".bak";
      writeFileSync(backup, previous, { flag: "wx", mode: 0o600 });
    }
    renameSync(temp, path);
  } finally {
    rmSync(temp, { force: true });
  }
  return { path, changed: true, backup };
}
