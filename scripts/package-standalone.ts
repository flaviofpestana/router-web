import { cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { releaseChecksum, releaseTargets } from "./release-targets";
import { verifyReleaseDirectory } from "./verify-release";

const repo = resolve(dirname(fileURLToPath(import.meta.url)), "..");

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


const sourceManifest = JSON.parse(readFileSync(join(repo, "package.json"), "utf8")) as {
  version: string; license: string; dependencies: Record<string, string>;
};
const dist = join(repo, "dist");
mkdirSync(dist, { recursive: true });
if (resolve(realpathSync(dist)) !== resolve(dist)) throw new Error("Release directory must be inside the workspace.");
const root = join(dist, "release");
if (existsSync(root) && (lstatSync(root).isSymbolicLink() || !lstatSync(root).isDirectory())) {
  throw new Error("Expected a regular release directory.");
}
const staging = mkdtempSync(join(dist, ".router-web-release-"));

function run(command: string[], failure: string): void {
  const proc = Bun.spawnSync({ cmd: [process.execPath, ...command], cwd: repo, stdout: "inherit", stderr: "inherit" });
  if (proc.exitCode !== 0) throw new Error(failure);
}

const assets = [
  ["scripts/install.sh", "install.sh"], ["scripts/install.ps1", "install.ps1"],
  [".env.example", ".env.example"], ["mcp.json", "mcp.json"], ["server.json", "server.json"],
  ["LICENSE", "LICENSE"], ["bun.lock", "bun.lock"],
  ["docs/THIRD_PARTY_NOTICES.md", "THIRD_PARTY_NOTICES.md"],
  ["docs/RELEASE_PROVENANCE.md", "RELEASE_PROVENANCE.md"],
  ["vendor/codex-chatgpt-web/LICENSE", "VENDOR-CODEX-CHATGPT-WEB-LICENSE"],
  ["vendor/codex-chatgpt-web/PROVENANCE.md", "VENDOR-CODEX-CHATGPT-WEB-PROVENANCE.md"],
] as const;

try {
  run(["scripts/apply-playwright-cdp-patch.ts"], "Playwright CDP patch failed before compilation.");
  const licenses = thirdPartyLicenseTexts();
  for (const target of releaseTargets) {
    const dir = join(staging, "router-web-" + target.id);
    mkdirSync(dir);
    const executable = "router-web" + target.extension;
    const bridge = "router-web-chatgpt-bridge" + target.extension;
    for (const [entry, output] of [["src/cli/main.ts", executable], ["scripts/standalone-web.ts", bridge]]) {
      run(["build", entry!, "--target=" + target.bunTarget, "--compile", "--env=disable", "--no-compile-autoload-dotenv", "--no-compile-autoload-bunfig", "--outfile", join(dir, output!)],
        "Compilation failed for " + target.id + " (" + output + ").");
    }
    for (const [source, destination] of assets) cpSync(join(repo, source), join(dir, destination));
    writeFileSync(join(dir, "THIRD_PARTY_LICENSE_TEXTS.txt"), licenses);
    writeFileSync(join(dir, "README-standalone.md"), [
      "# Router Web standalone", "",
      "Extract the full package. Run install.ps1 on Windows or sh install.sh on Linux/macOS.",
      "Add -Service (Windows) or --service (Linux/macOS) for optional per-user startup.",
      "Start the core using router-web serve --local-service. Open http://127.0.0.1:17844/ui.",
      "Start the separate ChatGPT bridge from the installation directory as needed.",
      "The dedicated Chrome profile and authentication are configured locally.",
      "Use router-web --help for client configuration and MCP commands.", "",
    ].join("\n"));
    const names = [...readdirSync(dir).sort(), "RELEASE-MANIFEST.json"].sort();
    writeFileSync(join(dir, "RELEASE-MANIFEST.json"), JSON.stringify({
      name: "router-web", version: sourceManifest.version, target: target.id,
      bun_version: Bun.version, executable, bridge, files: names,
      bundledDependencies: Object.keys(sourceManifest.dependencies).sort(),
      bundles_production_dependencies: true, requires_external_node_modules: false,
      includes_credentials_or_browser_profile: false, root_project_license: sourceManifest.license,
    }, null, 2) + "\n");
    writeFileSync(join(dir, "SHA256SUMS"), names.map(name => releaseChecksum(name, readFileSync(join(dir, name)))).join("\n") + "\n");
    verifyReleaseDirectory(dir, target);
    console.log(target.id + ": " + names.length + " files verified.");
  }
  const backup = staging + ".previous";
  if (existsSync(root)) renameSync(root, backup);
  try { renameSync(staging, root); }
  catch (error) {
    if (existsSync(backup)) renameSync(backup, root);
    throw error;
  }
  if (existsSync(backup)) rmSync(backup, { recursive: true });
} finally {
  if (existsSync(staging)) rmSync(staging, { recursive: true });
}
