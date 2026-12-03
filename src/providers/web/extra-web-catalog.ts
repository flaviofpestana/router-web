export const EXTRA_WEB_MODELS = [
  { id: "amazonia-web", name: "Amazônia IA", host: "plataforma.amazoniaia.com.br", startUrl: "https://plataforma.amazoniaia.com.br/" },
  { id: "maritaca-web", name: "Maritaca AI", host: "chat.maritaca.ai", startUrl: "https://chat.maritaca.ai/" },
  { id: "poe-web", name: "Poe", host: "poe.com", startUrl: "https://poe.com/" },
  { id: "copilot-web", name: "Microsoft Copilot", host: "copilot.com", startUrl: "https://copilot.com/", aliases: ["www.copilot.com"] },
  { id: "mistral-web", name: "Mistral", host: "chat.mistral.ai", startUrl: "https://chat.mistral.ai/work" },
] as const;

export type WebTarget = { host: string; aliases?: readonly string[]; pathPrefix?: string };

export function matchesWebTarget(raw: string, target: WebTarget): boolean {
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" || url.port || url.username || url.password) return false;
    if (url.hostname !== target.host && !target.aliases?.includes(url.hostname)) return false;
    const prefix = target.pathPrefix;
    return !prefix || url.pathname === prefix || url.pathname.startsWith(prefix + "/");
  } catch {
    return false;
  }
}
