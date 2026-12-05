import { expect, test } from "bun:test";
import { mkdtempSync, readFileSync, writeFileSync, existsSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { installClient, parseInstallArgs } from "../../src/cli/install";
import { serviceTemplate } from "../../src/cli/service-template";
import { createRouterMcpServer } from "../../src/mcp/server";
import { releaseTargets, detectReleaseTarget, releaseChecksums, verifyReleaseChecksums } from "../../scripts/release-targets";

test("standalone target selection and checksums cover all four platforms", () => {
  expect(releaseTargets.map(({ id }) => id)).toEqual(["windows-x64", "linux-x64", "darwin-arm64", "darwin-x64"]);
  for (const target of releaseTargets) {
    expect(detectReleaseTarget(target.platform, target.arch)).toBe(target.id);
    const payload = new Map([["router-web", new Uint8Array([1, 2])]]);
    const index = releaseChecksums(payload);
    expect(verifyReleaseChecksums(index, payload)).toBe(true);
    payload.set("router-web", new Uint8Array([3]));
    expect(verifyReleaseChecksums(index, payload)).toBe(false);
    expect(verifyReleaseChecksums(index + index, payload)).toBe(false);
  }
  expect(() => detectReleaseTarget("linux", "arm64")).toThrow();
});

test("install parsing, dry run, backup and OpenClaw invariants", async () => {
  for (const target of ["openclaw", "claude-code", "codex", "mcp"]) {
    expect(parseInstallArgs([target, "--dry-run"])).toEqual({ target, dryRun: true });
  }
  expect(() => parseInstallArgs(["codex", "--unknown"])).toThrow();
  const root = mkdtempSync(join(tmpdir(), "router-web-install-test-"));
  try {
    const path = join(root, "openclaw.json");
    const original = JSON.stringify({ agents: { defaults: { model: { primary: "router-web/auto" }, compaction: { mode: "safeguard" } } } });
    writeFileSync(path, original);
    const preview = await installClient({ target: "openclaw", path, dryRun: true });
    expect(preview.changed).toBe(true);
    expect(readFileSync(path, "utf8")).toBe(original);
    expect(preview.backup).toBeUndefined();
    const applied = await installClient({ target: "openclaw", path, dryRun: false, validateOpenClaw: () => true });
    expect(readFileSync(applied.backup!, "utf8")).toBe(original);
    const result = JSON.parse(readFileSync(path,"utf8"));
    expect(result.agents.defaults.compaction.mode).toBe("safeguard");
    expect(result.agents.defaults.model.primary).toBe("router-web/auto");
    const provider = result.models.providers["router-web"];
    expect(provider.baseUrl).toBe("http://127.0.0.1:17844/openclaw/v1");
    expect(provider.models).toHaveLength(24);
    expect(provider.models.some((m: {id:string}) => m.id === "groq-web")).toBe(false);
    const unsupported = join(root, "codex.toml");
    await expect(installClient({ target: "codex", path: unsupported, dryRun: false, codexSupportsOverride: () => false })).rejects.toThrow();
    expect(existsSync(unsupported)).toBe(false);
    const claude = join(root, "claude.json");
    await installClient({ target: "claude-code", path: claude, dryRun: false });
    expect(JSON.parse(readFileSync(claude, "utf8")).env).toEqual({ ANTHROPIC_BASE_URL: "http://127.0.0.1:17844", ANTHROPIC_MODEL: "auto" });
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("service templates escape essential paths and enforce loopback launch", () => {
  const mac = serviceTemplate("darwin", "/tmp/Router & Web");
  expect(mac).toContain("<string>com.router-web.agent</string>");
  expect(mac).toContain("/tmp/Router &amp; Web/router-web");
  expect(mac).toContain("<string>--local-service</string>");
  const linux = serviceTemplate("linux", "/tmp/Router Web");
  expect(linux).toContain('ExecStart="/tmp/Router Web/router-web" serve --local-service');
  expect(linux).toContain('WorkingDirectory="/tmp/Router Web"');
  expect(() => serviceTemplate("linux", "/tmp/x\ny")).toThrow();
});

test("MCP initializes over its transport and exposes only read-only allowlisted results", async () => {
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const server = createRouterMcpServer(async () => Response.json({ status: "ok", secret: "fixture-private-value" }));
  const client = new Client({ name: "test", version: "1.0.0" });
  await server.connect(serverTransport);
  await client.connect(clientTransport);
  try {
    const tools = (await client.listTools()).tools;
    expect(tools.map(t => t.name).sort()).toEqual(["router_health", "router_models", "router_route_info"]);
    expect(tools.every(t => t.annotations?.readOnlyHint)).toBe(true);
    const result = await client.callTool({ name: "router_health", arguments: {} });
    expect(JSON.stringify(result)).toContain("ok");
    expect(JSON.stringify(result)).not.toContain("fixture-private-value");
  } finally {
    await client.close();
    await server.close();
  }
});
