import { existsSync, lstatSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { releaseChecksum, releaseTargets } from "./release-targets";

export function verifyReleaseDirectory(dir: string, target: typeof releaseTargets[number]): number {
  const names = readdirSync(dir).filter(name => name !== "SHA256SUMS").sort();
  const manifest = JSON.parse(readFileSync(join(dir, "RELEASE-MANIFEST.json"), "utf8"));
  const core = "router-web" + target.extension;
  const bridge = "router-web-chatgpt-bridge" + target.extension;
  if (manifest.target !== target.id || manifest.executable !== core || manifest.bridge !== bridge
    || JSON.stringify(manifest.files) !== JSON.stringify(names)
    || ![core, bridge, "install.sh", "install.ps1", ".env.example"].every(name => names.includes(name))) {
    throw new Error("Unexpected release manifest for " + target.id);
  }
  const checksums = names.map(name => {
    const path = join(dir, name);
    if (!existsSync(path) || !lstatSync(path).isFile()) throw new Error("Expected regular file in release.");
    return releaseChecksum(name, readFileSync(path));
  }).join("\n") + "\n";
  if (!lstatSync(join(dir, "SHA256SUMS")).isFile()
    || readFileSync(join(dir, "SHA256SUMS"), "utf8").replace(/\r\n/g, "\n") !== checksums) {
    throw new Error("Checksum validation failed for " + target.id);
  }
  return names.length;
}

if (import.meta.main) {
  for (const target of releaseTargets) {
    const count = verifyReleaseDirectory(join(process.cwd(), "dist", "release", "router-web-" + target.id), target);
    console.log(target.id + ": " + count + "/" + count + " SHA-256 checks passed");
  }
}
