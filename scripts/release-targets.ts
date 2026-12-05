import { createHash } from "node:crypto";

export const releaseTargets = [
  { id: "windows-x64", platform: "win32", arch: "x64", bunTarget: "bun-windows-x64", extension: ".exe" },
  { id: "linux-x64", platform: "linux", arch: "x64", bunTarget: "bun-linux-x64", extension: "" },
  { id: "darwin-arm64", platform: "darwin", arch: "arm64", bunTarget: "bun-darwin-arm64", extension: "" },
  { id: "darwin-x64", platform: "darwin", arch: "x64", bunTarget: "bun-darwin-x64", extension: "" },
] as const;

export function detectReleaseTarget(platform: string, arch: string) {
  const target = releaseTargets.find(entry => entry.platform === platform && entry.arch === arch);
  if (!target) throw new Error("Unsupported OS or CPU architecture.");
  return target.id;
}

export function releaseChecksum(name: string, bytes: Uint8Array): string {
  if (name !== ".env.example" && !/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(name)) throw new Error("Invalid release filename.");
  return createHash("sha256").update(bytes).digest("hex") + "  " + name;
}

export function releaseChecksums(files: Map<string, Uint8Array>): string {
  return [...files.keys()].sort().map(name => releaseChecksum(name, files.get(name)!)).join("\n") + "\n";
}

export function verifyReleaseChecksums(checksums: string, files: Map<string, Uint8Array>): boolean {
  return files.size > 0 && checksums.replace(/\r\n/g, "\n") === releaseChecksums(files);
}
