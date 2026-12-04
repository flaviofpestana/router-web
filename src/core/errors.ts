export type ErrorLayer =
  | "ROUTER"
  | "POLICY"
  | "WEB_GOVERNOR"
  | "PROVIDER"
  | "AGENT"
  | "EXECUTOR"
  | "HANDOFF"
  | "STORAGE";

export class TokenFreeError extends Error {
  constructor(
    public readonly code: `${ErrorLayer}_${string}`,
    message: string,
    public readonly details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "TokenFreeError";
  }
}

export class ProviderFailure extends TokenFreeError {
  constructor(
    message: string,
    public readonly rateLimited = false,
    public readonly transient = true,
    details?: Record<string, unknown>,
  ) {
    super("PROVIDER_FAILURE", message, details);
  }
}

export function browserAttentionReason(error: unknown): string | undefined {
  if (!(error instanceof ProviderFailure) || error.rateLimited || error.transient) return;
  const reason = error.details?.reason;
  if (reason === "browser_attention_required" || reason === "human_verification_required" || reason === "captcha_required"
    || reason === "auth_required" || reason === "auth_unconfirmed"
    || reason === "cdp_tab_missing" || reason === "cdp_tab_ambiguous") return reason;
}
