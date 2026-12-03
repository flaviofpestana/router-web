import { mkdirSync, appendFileSync } from "node:fs";
import { resolve } from "node:path";

// Opt-in live acceptance. One submission per selected site, no automatic retry.
// Run inside the same host environment as Router Web; the executor only permits hostname.
const providers = process.argv.slice(2);
if (!providers.length || providers.some((id) => !/^[a-z]+-web$/.test(id))) {
  throw new Error("Usage: bun scripts/validate-web-providers.ts qwen-web deepseek-web ...");
}
const base = process.env.ROUTER_WEB_VALIDATION_URL ?? "http://127.0.0.1:17844";
// A freshly restarted systemd unit can be active before Bun binds the socket.
// Probe health only; never retry an inference submission after a lost response.
let ready = false;
for (let attempt = 0; attempt < 20; attempt++) {
  try {
    const response = await fetch(`${base}/health`, { signal: AbortSignal.timeout(1_000) });
    const health = await response.json() as { service?: string; status?: string };
    if (response.ok && health.service === "router-web" && health.status === "ok") { ready = true; break; }
  } catch { /* bounded startup readiness */ }
  await Bun.sleep(500);
}
if (!ready) throw new Error("Router Web is unavailable; no provider inference was attempted");
const reportDir = resolve("replica/evidence");
mkdirSync(reportDir, { recursive: true });
const report = resolve(reportDir, `web-acceptance-${Date.now()}.jsonl`);
console.log(JSON.stringify({ report, scope: "Router HTTP -> fixed hostname executor -> pinned browser synthesis; not Telegram acceptance" }));
const tools = [{ type: "function", name: "exec", description: "Run a local command", parameters: {
  type: "object", properties: { command: { type: "string" } }, required: ["command"],
} }];

async function request(body: unknown): Promise<any> {
  const token = process.env.ROUTER_WEB_ACCESS_TOKEN;
  const response = await fetch(`${base}/v1/responses`, {
    method: "POST", headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body), signal: AbortSignal.timeout(210_000),
  });
  const value = await response.json();
  if (!response.ok) throw new Error(`HTTP ${response.status}: ${JSON.stringify(value)}`);
  return value;
}

let failures = 0;
for (const model of providers) {
  const started = Date.now();
  const tag = `RW-${crypto.randomUUID()}`;
  try {
    const input = [{ role: "user", content: "Execute hostname neste computador. Depois explique brevemente o resultado e inclua o verification_tag fornecido pelo executor na resposta." }];
    const planned = await request({ model, input, tools, stream: false });
    const calls = planned.output?.filter((item: any) => item.type === "function_call") ?? [];
    if (planned.router_web?.provider_id !== model || calls.length !== 1 || calls[0].name !== "exec") {
      throw new Error("Pinned provider did not produce exactly one exec call");
    }
    const args = JSON.parse(calls[0].arguments);
    if (args.command !== "hostname" || Object.keys(args).some((key) => key !== "command")) {
      throw new Error("Refused executor arguments outside the fixed hostname allowlist");
    }
    const proc = Bun.spawn(["hostname"], { stdout: "pipe", stderr: "pipe" });
    const hostname = (await new Response(proc.stdout).text()).trim();
    if (await proc.exited !== 0 || !hostname) throw new Error("Local hostname execution failed");
    const completed = await request({ model, tools, stream: false, previous_response_id: planned.id,
      input: [{ type: "function_call_output", call_id: calls[0].call_id,
        output: JSON.stringify({ stdout: hostname, exit_code: 0, verification_tag: tag }) }],
    });
    const text = (completed.output ?? []).flatMap((item: any) => (item.content ?? []).map((part: any) => part.text ?? "")).join("\n");
    const browser = completed.router_web?.response_source === "browser" && completed.router_web?.browser_provider === model;
    const passed = completed.router_web?.provider_id === model && browser && text.includes(tag) && text.includes(hostname);
    const row = { model, passed, browser, exec: true, hostname, tag, text, route: completed.router_web, durationMs: Date.now() - started };
    appendFileSync(report, JSON.stringify(row) + "\n");
    console.log(JSON.stringify(row));
    if (!passed) failures++;
  } catch (error) {
    failures++;
    const row = { model, passed: false, error: String(error), durationMs: Date.now() - started };
    appendFileSync(report, JSON.stringify(row) + "\n");
    console.log(JSON.stringify(row));
  }
}
process.exitCode = failures ? 1 : 0;
