import { appendFileSync, existsSync, mkdirSync, renameSync, rmSync, statSync } from "node:fs";
import { dirname } from "node:path";
import type { ToolExecutionSummary } from "./observability";

export type SanitizedAuditEvent = {
  timestamp: string;
  requestId: string;
  requestedModel: string;
  finalProvider: string | null;
  fallbackChain: string[];
  tools: ToolExecutionSummary[];
  status: number;
  latencyMs: number;
};

type AuditInput = Omit<SanitizedAuditEvent, "timestamp" | "requestedModel" | "finalProvider"> & {
  requestedModel?: string;
  finalProvider?: string | null;
} & Record<string, unknown>;

export class RouterAuditLog {
  readonly #events: SanitizedAuditEvent[] = [];
  readonly #maxEvents: number;
  readonly #maxBytes: number;
  readonly #now: () => Date;

  constructor(private readonly options: {
    filePath?: string;
    maxEvents?: number;
    maxBytes?: number;
    now?: () => Date;
  } = {}) {
    this.#maxEvents = options.maxEvents ?? 50;
    this.#maxBytes = options.maxBytes ?? 512 * 1024;
    this.#now = options.now ?? (() => new Date());
  }

  record(input: AuditInput): SanitizedAuditEvent {
    const event: SanitizedAuditEvent = {
      timestamp: this.#now().toISOString(),
      requestId: input.requestId,
      requestedModel: input.requestedModel || "auto",
      finalProvider: input.finalProvider ?? null,
      fallbackChain: [...input.fallbackChain],
      tools: input.tools.map((tool) => ({ name: tool.name, status: tool.status })),
      status: Math.max(0, Math.round(input.status)),
      latencyMs: Math.max(0, Math.round(input.latencyMs)),
    };
    this.#events.push(event);
    while (this.#events.length > this.#maxEvents) this.#events.shift();
    this.#append(event);
    return event;
  }

  recent(): SanitizedAuditEvent[] {
    return this.#events.map((event) => ({ ...event, fallbackChain: [...event.fallbackChain], tools: event.tools.map((tool) => ({ ...tool })) }));
  }

  #append(event: SanitizedAuditEvent): void {
    const filePath = this.options.filePath;
    if (!filePath) return;
    mkdirSync(dirname(filePath), { recursive: true });
    const line = `${JSON.stringify(event)}\n`;
    if (existsSync(filePath) && statSync(filePath).size + Buffer.byteLength(line) > this.#maxBytes) {
      const rotated = filePath.replace(/\.jsonl$/i, ".1.jsonl");
      rmSync(rotated, { force: true });
      renameSync(filePath, rotated);
    }
    appendFileSync(filePath, line, { encoding: "utf8", mode: 0o600 });
  }
}
