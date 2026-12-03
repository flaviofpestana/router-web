/** Loopback keeps existing clients compatible; network access needs a bearer token. */
export function validateListenSecurity(hostname: string, apiToken?: string): void {
  if (!["127.0.0.1", "::1", "localhost"].includes(hostname) && !apiToken?.trim()) {
    throw new Error("Router Web requires ROUTER_WEB_ACCESS_TOKEN when listening on a non-loopback interface");
  }
}
