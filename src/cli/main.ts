import { readFileSync, existsSync } from "node:fs";
import { basename, join } from "node:path";
import { parseEnv } from "node:util";
import { installClient, parseInstallArgs } from "./install";
import { serviceTemplate } from "./service-template";

async function main(): Promise<void> {
  const [command = "serve", ...args] = process.argv.slice(2);
  if (command === "--help" || command === "help") {
    console.log("router-web serve [--local-service]\nrouter-web install <openclaw|claude-code|codex|mcp> [--dry-run]\nrouter-web mcp");
  } else if (command === "install") {
    const options = parseInstallArgs(args);
    const isBun = /^bun(?:\.exe)?$/i.test(basename(process.execPath));
    const launcher: [string, ...string[]] = isBun
      ? [process.execPath, "run", Bun.main, "mcp"] : [process.execPath, "mcp"];
    const result = await installClient({ ...options, launcher });
    console.log(options.dryRun ? "Dry run: no client files changed." : "Client configuration saved.");
    if (result.backup) console.log("Dated backup created alongside the configuration.");
  } else if (command === "mcp" && args.length === 0) {
    await (await import("../mcp/server")).runRouterMcp();
  } else if (command === "service-template" && args.length === 2 && (args[0] === "darwin" || args[0] === "linux")) {
    process.stdout.write(serviceTemplate(args[0], args[1]!));
  } else if (command === "serve" && (args.length === 0 || (args.length === 1 && args[0] === "--local-service"))) {
    const dotfile = join(process.cwd(), ".env");
    if (existsSync(dotfile)) {
      for (const [key, value] of Object.entries(parseEnv(readFileSync(dotfile, "utf8")))) {
        process.env[key] ??= value;
      }
    }
    if (args[0] === "--local-service") {
      process.env.ROUTER_WEB_HOST = "127.0.0.1";
      process.env.ROUTER_WEB_PORT = "17844";
    }
    await import("../service/server");
  } else {
    throw new Error("Invalid command. Run router-web --help.");
  }
}

try {
  await main();
} catch (error) {
  // Client parse errors can embed input values in their exception text.
  console.error(error instanceof SyntaxError ? "Client configuration must be valid JSON." : error instanceof Error ? error.message : "Router Web command failed.");
  process.exitCode = 1;
}
