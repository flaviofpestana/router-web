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
