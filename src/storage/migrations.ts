import type { Database } from "bun:sqlite";

const migrations = [
  `
  CREATE TABLE IF NOT EXISTS schema_migrations (
    version INTEGER PRIMARY KEY,
    applied_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS providers (
    id TEXT PRIMARY KEY,
    family TEXT NOT NULL,
    enabled INTEGER NOT NULL DEFAULT 1
  );
  CREATE TABLE IF NOT EXISTS models (
    id TEXT NOT NULL,
    provider_id TEXT NOT NULL,
    family TEXT NOT NULL,
    PRIMARY KEY (provider_id, id)
  );
  CREATE TABLE IF NOT EXISTS route_observations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    provider_id TEXT NOT NULL,
    model_id TEXT NOT NULL,
    family TEXT NOT NULL,
    agent_id TEXT NOT NULL,
    success INTEGER NOT NULL,
    latency_ms INTEGER,
    tool_success INTEGER,
    observed_cost REAL,
    created_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS route_decisions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    task_id TEXT NOT NULL,
    turn_id TEXT NOT NULL,
    selected_provider_id TEXT NOT NULL,
    selected_model_id TEXT NOT NULL,
    family TEXT NOT NULL,
    audit_json TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS provider_health (
    provider_id TEXT PRIMARY KEY,
    available INTEGER NOT NULL,
    consecutive_failures INTEGER NOT NULL DEFAULT 0,
    updated_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS cooldowns (
    provider_id TEXT PRIMARY KEY,
    until_ms INTEGER NOT NULL,
    reason TEXT NOT NULL,
    updated_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS learning_weights (
    provider_id TEXT PRIMARY KEY,
    score REAL NOT NULL DEFAULT 0.5,
    samples INTEGER NOT NULL DEFAULT 0,
    updated_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS tasks (
    task_id TEXT PRIMARY KEY,
    agent_id TEXT NOT NULL,
    privacy_class TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS turns (
    turn_id TEXT PRIMARY KEY,
    task_id TEXT NOT NULL,
    parent_turn_id TEXT,
    attempt_id TEXT NOT NULL,
    route_id TEXT,
    created_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS context_handoffs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    task_id TEXT NOT NULL,
    source_turn_id TEXT NOT NULL,
    payload_json TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS tool_requests (
    request_id TEXT PRIMARY KEY,
    task_id TEXT NOT NULL,
    turn_id TEXT NOT NULL,
    tool_name TEXT NOT NULL,
    args_digest TEXT NOT NULL,
    status TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS execution_receipts (
    request_id TEXT PRIMARY KEY,
    task_id TEXT NOT NULL,
    turn_id TEXT NOT NULL,
    agent_id TEXT NOT NULL,
    tool_name TEXT NOT NULL,
    executor TEXT NOT NULL,
    started_at INTEGER NOT NULL,
    completed_at INTEGER NOT NULL,
    status TEXT NOT NULL,
    exit_code INTEGER,
    result_digest TEXT,
    side_effects_performed INTEGER NOT NULL,
    result_json TEXT
  );
  CREATE TABLE IF NOT EXISTS idempotency_keys (
    request_id TEXT PRIMARY KEY,
    request_digest TEXT NOT NULL,
    status TEXT NOT NULL,
    result_json TEXT,
    updated_at INTEGER NOT NULL
  );
  `,
];

export function applyMigrations(db: Database): void {
  db.exec(migrations[0]!);
  const exists = db.query("SELECT version FROM schema_migrations WHERE version = 1").get() as { version: number } | null;
  if (!exists) {
    db.query("INSERT INTO schema_migrations(version, applied_at) VALUES (1, ?)").run(Date.now());
  }
}
