import { expect, test } from "bun:test";
import { CHATGPT_EFFORT_SLIDER_MAX_OPTIONS } from "../vendor/codex-chatgpt-web/src/chatgpt-session";

test("vendored ChatGPT inline effort picker accepts the six-plus position layout", () => {
  expect(CHATGPT_EFFORT_SLIDER_MAX_OPTIONS).toBeGreaterThanOrEqual(8);
  expect(6).toBeLessThanOrEqual(CHATGPT_EFFORT_SLIDER_MAX_OPTIONS);
  expect(8).toBeLessThanOrEqual(CHATGPT_EFFORT_SLIDER_MAX_OPTIONS);
});
