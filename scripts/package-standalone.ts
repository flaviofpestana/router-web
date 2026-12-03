// B05: build a self-contained Router Web ChatGPT bridge release directory
// per platform. Output: dist/release/router-web-bridge-<platform>/ with the
// compiled bridge with bundled production dependencies, portable launchers
// and usage/license docs. Credentials, browser
// profiles and runtime homes are never copied into the package.
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, "..");
const targets = [
  { platform: "windows-x64", outfile: "router-web-chatgpt-bridge.exe", bunTarget: "bun-windows-x64" },
  { platform: "linux-x64", outfile: "router-web-chatgpt-bridge", bunTarget: "bun-linux-x64" },
] as const;

const release = "0.1.0";
const root = join(repo, "dist", "release");
rmSync(root, { recursive: true, force: true });
mkdirSync(root, { recursive: true });

const sourceManifest = JSON.parse(readFileSync(join(repo, "package.json"), "utf8")) as Record<string, unknown>;
const runtimeDependencies = sourceManifest.dependencies as Record<string, string>;

// Patch before bundling so the compiled executable contains the CDP fix.
const patchRuntime = Bun.spawnSync({
  cmd: [process.execPath, join(repo, "scripts", "apply-playwright-cdp-patch.ts")],
  cwd: repo,
  stdout: "inherit",
  stderr: "inherit",
});
if (patchRuntime.exitCode !== 0) throw new Error("playwright CDP patch failed before bundling");

function thirdPartyLicenseTexts(): string {
  const packages = new Map<string, string>();
  const visit = (directory: string): void => {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      if (!entry.isDirectory() || entry.name.startsWith(".")) continue;
      const child = join(directory, entry.name);
      if (entry.name.startsWith("@")) {
        visit(child);
        continue;
      }
      const manifestPath = join(child, "package.json");
      if (existsSync(manifestPath)) {
        const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as Record<string, unknown>;
        const name = typeof manifest.name === "string" ? manifest.name : entry.name;
        const version = typeof manifest.version === "string" ? manifest.version : "unknown";
        const license = typeof manifest.license === "string" ? manifest.license : "UNDECLARED";
        const licenseFiles = readdirSync(child, { withFileTypes: true })
          .filter((candidate) => candidate.isFile() && /^(licen[cs]e|copying|notice)(\..*)?$/i.test(candidate.name))
          .map((candidate) => readFileSync(join(child, candidate.name), "utf8").trim())
          .filter(Boolean);
        packages.set(`${name}@${version}`, [
          `===== ${name}@${version} — ${license} =====`,
          licenseFiles.length ? licenseFiles.join("\n\n") : `Declared SPDX license: ${license}. See the package's upstream distribution for full text.`,
        ].join("\n"));
      }
      const nested = join(child, "node_modules");
      if (existsSync(nested)) visit(nested);
    }
  };
  visit(join(repo, "node_modules"));
  return `${[...packages.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([, text]) => text).join("\n\n")}\n`;
}

const bundledLicenseTexts = thirdPartyLicenseTexts();

const readme = `# Router Web ChatGPT bridge — standalone package

Self-contained bridge for the Router Web core (browser-only ChatGPT Web provider).

## Layout
- \`router-web-chatgpt-bridge(.exe)\` — compiled Bun executable of \`scripts/standalone-web.ts\`.
- production dependencies are bundled into the executable; Playwright CDP patch applied before compilation.
- \`THIRD_PARTY_LICENSE_TEXTS.txt\` — collected license texts for the installed dependency graph.
- launcher (\`.ps1\` on Windows, \`.sh\` on Linux) — starts/login/check helpers.

## Usage
- Start: run the launcher.
- Login once (opens the dedicated browser flow): \`./router-web-chatgpt-bridge(.exe) --login\`
- Health/config check without login: \`./router-web-chatgpt-bridge(.exe) --check\`

## Environment
- \`ROUTER_WEB_CHATGPT_WEB_HOME\` (default \`~/.router-web/chatgpt-web\`) — runtime home. Never bundle this directory; it contains sessions.
- \`ROUTER_WEB_CHATGPT_BRIDGE_PORT\` (default 17846) — bridge port.
- \`ROUTER_WEB_CDP_URL\` — attach an already authenticated dedicated Chrome instead of the managed browser.

## Privacy
The package contains code only. Cookies, chat history, credentials and browser
profiles live exclusively in the runtime home on the target machine.
`;

for (const target of targets) {
  const dir = join(root, `router-web-bridge-${target.platform}`);
  mkdirSync(dir, { recursive: true });
  console.log(`building ${target.platform} …`);
  const proc = Bun.spawnSync({
    cmd: [process.execPath, "build", "scripts/standalone-web.ts", `--target=${target.bunTarget}`, "--compile", "--outfile", join(dir, target.outfile)],
    cwd: repo,
    stdout: "inherit",
    stderr: "inherit",
  });
  if (proc.exitCode !== 0) throw new Error(`bridge compile failed for ${target.platform}`);
  writeFileSync(join(dir, "README-standalone.md"), readme);
  writeFileSync(join(dir, "package.json"), JSON.stringify({
    name: `router-web-bridge-${target.platform}`,
    version: release,
    private: true,
    description: "Router Web standalone ChatGPT Web bridge (code only; no credentials)",
    bundledDependencies: Object.keys(runtimeDependencies).sort(),
  }, null, 2));
  cpSync(join(repo, "bun.lock"), join(dir, "bun.lock"));
  cpSync(join(repo, "docs", "THIRD_PARTY_NOTICES.md"), join(dir, "THIRD_PARTY_NOTICES.md"));
  cpSync(join(repo, "docs", "RELEASE_PROVENANCE.md"), join(dir, "RELEASE_PROVENANCE.md"));
  cpSync(join(repo, "vendor", "codex-chatgpt-web", "LICENSE"), join(dir, "VENDOR-CODEX-CHATGPT-WEB-LICENSE"));
  cpSync(join(repo, "vendor", "codex-chatgpt-web", "PROVENANCE.md"), join(dir, "VENDOR-CODEX-CHATGPT-WEB-PROVENANCE.md"));
  writeFileSync(join(dir, "THIRD_PARTY_LICENSE_TEXTS.txt"), bundledLicenseTexts);
  writeFileSync(join(dir, "start-standalone-web.ps1"), [
    "param([switch]$Login, [switch]$Check)",
    '$ErrorActionPreference = "Stop"',
    '$binary = Join-Path $PSScriptRoot "router-web-chatgpt-bridge.exe"',
    'if (!(Test-Path -LiteralPath $binary)) { throw "Router Web bridge executable is missing at $binary" }',
    "$options = @()",
    'if ($Login) { $options += "--login" }',
    'if ($Check) { $options += "--check" }',
    "& $binary @options",
    "exit $LASTEXITCODE",
    "",
  ].join("\r\n"));
  writeFileSync(join(dir, "start-standalone-web.sh"), [
    "#!/bin/sh",
    "set -e",
    "DIR=\"$(cd \"$(dirname \"$0\")\" && pwd)\"",
    "BIN=\"$DIR/router-web-chatgpt-bridge\"",
    'exec "$BIN" "$@"',
    "",
  ].join("\n"), { mode: 0o755 });
  const manifest = {
    name: "router-web-chatgpt-bridge",
    version: release,
    target: target.platform,
    bun_version: Bun.version,
    executable: target.outfile,
    bundles_production_dependencies: true,
    requires_external_node_modules: false,
    includes_credentials_or_browser_profile: false,
    root_project_license: "MIT",
  };
  writeFileSync(join(dir, "RELEASE-MANIFEST.json"), `${JSON.stringify(manifest, null, 2)}\n`);
  const checksummed = [target.outfile, "start-standalone-web.ps1", "start-standalone-web.sh", "RELEASE-MANIFEST.json"];
  const checksums = checksummed.map((name) => {
    const hash = createHash("sha256").update(readFileSync(join(dir, name))).digest("hex");
    return `${hash}  ${name}`;
  });
  writeFileSync(join(dir, "SHA256SUMS"), `${checksums.join("\n")}\n`);
  console.log(`packaged: ${dir}`);
}
console.log("done");
