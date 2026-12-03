import type { ToolExecutionRequest, ToolExecutionResult, ToolExecutor } from "./execution-service";

type ExecArgs = { command: string; node: string };

export function openClawAgentTimeoutSeconds(): number {
  const raw = Number(process.env.ROUTER_WEB_OPENCLAW_AGENT_TIMEOUT_SECONDS ?? "720");
  if (!Number.isFinite(raw)) return 720;
  return Math.min(1_200, Math.max(120, Math.trunc(raw)));
}

export class OpenClawAgentExecutor implements ToolExecutor {
  constructor(private readonly options: {
    openclaw?: string | string[];
    model?: string;
    cwd?: string;
  } = {}) {}

  async execute(request: ToolExecutionRequest): Promise<ToolExecutionResult> {
    if (request.toolName !== "exec") throw new Error(`Unsupported OpenClaw tool: ${request.toolName}`);
    const args = request.args as Partial<ExecArgs>;
    if (typeof args.command !== "string" || !args.command.trim()) throw new Error("exec.command must be a non-empty string");
    if (typeof args.node !== "string" || !args.node.trim()) throw new Error("exec.node must be a non-empty string");

    const prompt = [
      `/exec node=${args.node}`,
      "Execute one shell command through the OpenClaw exec tool.",
      "Use host=node and the exact node supplied below.",
      "Do not alter, split, explain, or execute any other command.",
      `node=${JSON.stringify(args.node)}`,
      `command=${JSON.stringify(args.command)}`,
      "Return only the command stdout after the tool succeeds.",
    ].join("\n");
    const openclaw = this.options.openclaw ?? "openclaw";
    const command = Array.isArray(openclaw) ? openclaw : [openclaw];
    const proc = Bun.spawn([
      ...command,
      "agent", "exec", prompt,
      "--model", this.options.model ?? "ollama/qwen3.5:4b",
      "--code-mode", "direct",
      "--json",
      "--timeout", String(openClawAgentTimeoutSeconds()),
      ...(this.options.cwd ? ["--cwd", this.options.cwd] : []),
    ], { stdout: "pipe", stderr: "pipe" });

    const [stdout, stderr, exitCode] = await Promise.all([
      new Response(proc.stdout).text(),
      new Response(proc.stderr).text(),
      proc.exited,
    ]);
    if (exitCode !== 0) throw new Error(`OpenClaw agent exec failed (${exitCode}): ${stderr.trim() || stdout.trim()}`);
    const envelope = JSON.parse(stdout) as {
      ok?: boolean;
      final?: unknown;
      toolSummary?: { failures?: number } | unknown;
    };
    if (envelope.ok !== true) throw new Error(`OpenClaw agent exec did not report success: ${stdout.trim()}`);

    const toolSummary = envelope.toolSummary as { calls?: number; tools?: string[]; failures?: number } | undefined;
    if ((toolSummary?.failures ?? 0) > 0) {
      throw new Error(`OpenClaw tool execution failed: ${JSON.stringify(envelope.toolSummary)}`);
    }
    if (!toolSummary || !Number.isInteger(toolSummary.calls) || (toolSummary.calls ?? 0) < 1
      || !Array.isArray(toolSummary.tools) || !toolSummary.tools.includes("exec") || toolSummary.failures !== 0) {
      throw new Error("OpenClaw did not confirm an exec tool call with zero failures");
    }

    const finalText = typeof envelope.final === "string" ? envelope.final.trim() : "";
    if (finalText.startsWith("[tool error]")) {
      throw new Error(`OpenClaw tool execution failed: ${finalText}`);
    }

    return {
      result: { output: envelope.final ?? null, toolSummary: envelope.toolSummary ?? null },
      exitCode,
      sideEffectsPerformed: true,
    };
  }
}
