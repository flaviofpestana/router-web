import { expect, test } from "bun:test";
import { validateListenSecurity } from "../../src/service/listen-security";

test("network listeners require a nonempty token while loopback remains compatible", () => {
  for (const host of ["127.0.0.1", "::1", "localhost"]) {
    expect(() => validateListenSecurity(host)).not.toThrow();
  }
  for (const host of ["0.0.0.0", "::", "192.0.2.10"]) {
    expect(() => validateListenSecurity(host)).toThrow("ROUTER_WEB_ACCESS_TOKEN");
    expect(() => validateListenSecurity(host, "  ")).toThrow("ROUTER_WEB_ACCESS_TOKEN");
    expect(() => validateListenSecurity(host, "test-token")).not.toThrow();
  }
});
