import { expect, test } from "bun:test";
import { useAtomicPromptInsertion } from "../../src/providers/web/claude-web";

test("uses atomic insertion for an OpenClaw-sized Claude prompt", () => {
  expect(useAtomicPromptInsertion("x".repeat(100_000))).toBe(true);
});

test("uses atomic insertion for a compact Router Web tool prompt", () => {
  expect(useAtomicPromptInsertion("x".repeat(900))).toBe(true);
});

test("keeps natural typing for a short direct Claude prompt", () => {
  expect(useAtomicPromptInsertion("Responda somente CLAUDE_OK")).toBe(false);
});

test("uses atomic insertion for a short multiline tool-result prompt", () => {
  expect(useAtomicPromptInsertion("Resultado real:\nPC-ATENDIMENTO\n6.18.33.2-microsoft-standard-WSL2")).toBe(true);
});
