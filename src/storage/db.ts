import { Database } from "bun:sqlite";
import { TokenFreeError } from "../core/errors";
import { applyMigrations } from "./migrations";

const SECRET_KEY = /(authorization|cookie|api[-_]?key|bearer|session[-_]?token|access[-_]?token|refresh[-_]?token)/i;

export function assertSecretFree(value: unknown, path = "root"): void {
  if (!value || typeof value !== "object") return;
  if (Array.isArray(value)) {
    value.forEach((entry, index) => assertSecretFree(entry, `${path}[${index}]`));
    return;
  }
  for (const [key, nested] of Object.entries(value as Record<string, unknown>)) {
    if (SECRET_KEY.test(key)) {
      throw new TokenFreeError("STORAGE_SECRET_REJECTED", `Credential-shaped field cannot be persisted: ${path}.${key}`);
    }
    assertSecretFree(nested, `${path}.${key}`);
  }
}

export class TokenFreeDb {
  readonly db: Database;

  constructor(path = ":memory:") {
    this.db = new Database(path, { create: true });
    this.db.run("PRAGMA journal_mode = WAL");
    this.db.run("PRAGMA foreign_keys = ON");
    applyMigrations(this.db);
  }

  close(): void {
    this.db.close();
  }
}
