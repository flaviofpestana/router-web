import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";

const sensitivePatterns = [
  /\b(?:set-cookie|cookie|authorization|proxy-authorization|x-api-key|api[_ -]?key|(?:access|refresh|session|auth|id)[_ -]?token|token|password|passwd|senha|secret|client[_ -]?secret|session[_ -]?id)\b\s*["'`]?[ \t]*[:=][ \t]*\S/i,
  /\b(?:Bearer|Basic)\s+[\w+/=-]{8,}/i,
  /\b(?:sk-(?:proj-)?|gh[pousr]_|github_pat_|AKIA|AIza|xox[baprs]-)[\w-]{16,}/,
  /\beyJ[\w-]{8,}\.[\w-]{8,}\.[\w-]+/,
  /\b\d{7,12}:[\w-]{25,}\b/,
  /-----BEGIN (?:[A-Z]+ )*PRIVATE KEY-----/,
  /\b(?:https?|wss?):\/\/[^\s<>()`]+[?#][^\s<>()`]+/i,
  /\b(?:https?|wss?):\/\/[^\s/]+@/i,
  /(?:User[ _]Data|google-chrome(?:-beta)?|chromium|chrome[ _-]profile|browser[ _-]profile|\.openclaw[/\\]agents)[/\\]/i,
  /(?:--user-data-dir|--profile-directory)(?:[=\s]|$)/i,
];

export function validateContext(content: string): { lines: number; characters: number } {
  const lines = content.replace(/\r\n?/g, "\n").replace(/\n$/, "").split("\n").length;
  if (!content.trim()) throw new Error("O contexto está vazio.");
  if (lines > 80) throw new Error("O contexto excede 80 linhas.");
  if (content.length > 3500) throw new Error("O contexto excede 3500 caracteres.");
  if (sensitivePatterns.some(pattern => pattern.test(content))) {
    throw new Error("Contexto contém um padrão sensível.");
  }
  return { lines, characters: content.length };
}

export async function syncContext(source: string, vault: string) {
  const content = await readFile(source, "utf8");
  const size = validateContext(content);
  const marker = await stat(join(vault, ".obsidian")).catch(() => null);
  if (!marker?.isDirectory()) throw new Error("Cofre Teo-Memory não encontrado.");

  const directory = join(vault, "Router Web");
  await mkdir(directory, { recursive: true });
  const target = join(directory, "CONTEXTO-ATIVO.md");
  const temporary = join(directory, `.contexto-ativo-${randomUUID()}.tmp`);
  try {
    await writeFile(temporary, content, { encoding: "utf8", flag: "wx" });
    await rename(temporary, target);
  } finally {
    await rm(temporary, { force: true });
  }
  return size;
}

if (import.meta.main) {
  const windowsHome = process.platform === "win32" ? homedir() : join("/mnt/c/Users", basename(homedir()));
  const vault = process.env.ROUTER_WEB_OBSIDIAN_VAULT
    ?? join(windowsHome, "Documents", "Obsidian", "Teo-Memory");
  const source = fileURLToPath(new URL("../docs/CONTEXTO-ATIVO.md", import.meta.url));
  try {
    const { lines, characters } = await syncContext(source, vault);
    console.log(`CONTEXTO-ATIVO.md espelhado no Obsidian (${lines} linhas, ${characters} caracteres).`);
  } catch (error) {
    console.error(error instanceof Error && !("code" in error) ? error.message : "Falha ao acessar a nota ou o cofre.");
    process.exitCode = 1;
  }
}
