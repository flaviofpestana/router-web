import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const repo = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const rootManifest = JSON.parse(readFileSync(join(repo, "package.json"), "utf8")) as Record<string, unknown>;
const rootLicense = typeof rootManifest.license === "string" ? rootManifest.license : "UNDECLARED";
const nodeModules = join(repo, "node_modules");
const accepted = new Set(["MIT", "Apache-2.0", "BSD-2-Clause", "BSD-3-Clause", "ISC"]);
const packages = new Map<string, { name: string; version: string; license: string }>();

function visit(directory: string): void {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.name.startsWith(".")) continue;
    const child = join(directory, entry.name);
    if (entry.name.startsWith("@")) {
      visit(child);
      continue;
    }
    const manifest = join(child, "package.json");
    if (existsSync(manifest)) {
      const parsed = JSON.parse(readFileSync(manifest, "utf8")) as Record<string, unknown>;
      const name = typeof parsed.name === "string" ? parsed.name : entry.name;
      const version = typeof parsed.version === "string" ? parsed.version : "unknown";
      const license = typeof parsed.license === "string" ? parsed.license : "UNDECLARED";
      packages.set(`${name}@${version}`, { name, version, license });
    }
    const nested = join(child, "node_modules");
    if (existsSync(nested)) visit(nested);
  }
}

if (!existsSync(nodeModules)) throw new Error("node_modules is missing; run bun install first");
visit(nodeModules);

const undeclared = [...packages.values()].filter((item) => item.license === "UNDECLARED");
const unsupported = [...packages.values()].filter((item) => item.license !== "UNDECLARED" && !accepted.has(item.license));
const families = [...new Set([...packages.values()].map((item) => item.license))].sort();
const vendorLicense = join(repo, "vendor", "codex-chatgpt-web", "LICENSE");
const vendorProvenance = join(repo, "vendor", "codex-chatgpt-web", "PROVENANCE.md");
if (!existsSync(vendorLicense) || !existsSync(vendorProvenance)) {
  throw new Error("Vendored ChatGPT bridge license/provenance is incomplete");
}
if (rootLicense !== "AGPL-3.0-only") {
  throw new Error(`Root project license is missing or unsupported: ${rootLicense}`);
}

console.log([
  `packages=${packages.size}`,
  `license_families=${families.join(",")}`,
  `undeclared=${undeclared.length}`,
  `unsupported=${unsupported.length}`,
  "vendor_codex_chatgpt_web=MIT",
  `root_project_license=${rootLicense}`,
].join(" "));

if (undeclared.length || unsupported.length) {
  const problemNames = [...undeclared, ...unsupported].map((item) => `${item.name}@${item.version}`).sort();
  console.error(`license review required for: ${problemNames.join(", ")}`);
  process.exit(1);
}
