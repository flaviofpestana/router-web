import { expect, test } from "bun:test";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { syncContext, validateContext } from "../scripts/sync-context";

test("enforces both size limits and accepts CRLF with a final newline", () => {
  expect(validateContext("estado\r\nativo\r\n")).toEqual({ lines: 2, characters: 15 });
  expect(() => validateContext("a\n".repeat(81))).toThrow("80");
  expect(() => validateContext("a".repeat(3501))).toThrow("3500");
});

test.each([
  "Authorization: Bearer synthetic-example",
  "Cookie: synthetic=value",
  "api_key = simulated-secret",
  "access_token: example",
  "https://example.test/chat?session=example",
  "https://example.test/chat#token=example",
  "C:\\Synthetic\\Chrome\\User Data\\Profile 1",
  "/synthetic/.config/google-chrome/Profile 1",
  "-----BEGIN PRIVATE KEY-----",
])("rejects sensitive syntax without including the value in errors: %s", (sample) => {
  expect(() => validateContext(sample)).toThrow(/^Contexto contém um padrão sensível\.$/);
});

test("replaces the prior note and preserves it on a failed validation", async () => {
  const root = await mkdtemp(join(tmpdir(), "router-context-"));
  try {
    const vault = join(root, "vault");
    const source = join(root, "CONTEXTO-ATIVO.md");
    const target = join(vault, "Router Web", "CONTEXTO-ATIVO.md");
    await mkdir(join(vault, ".obsidian"), { recursive: true });
    await writeFile(source, "estado anterior\n");
    await syncContext(source, vault);
    await writeFile(source, "estado atual\n");
    await syncContext(source, vault);
    expect(await readFile(target, "utf8")).toBe("estado atual\n");
    await writeFile(source, "Cookie: simulated=blocked");
    await expect(syncContext(source, vault)).rejects.toThrow("padrão sensível");
    expect(await readFile(target, "utf8")).toBe("estado atual\n");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
