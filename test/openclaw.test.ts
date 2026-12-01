import { test } from "node:test";
import assert from "node:assert/strict";
import { errorDetail, failureReason } from "../server/openclaw.ts";

test("gateway errors surface their message instead of the connection footer", () => {
  const output = '{\n "error": {\n  "code": "UNAVAILABLE",\n  "message": "Chat metadata is starting; retry shortly."\n },\n "gateway": {\n  "url": "ws://127.0.0.1:18789"\n }\n}';
  assert.equal(errorDetail(output), "Chat metadata is starting; retry shortly.");
});

test("plain text errors keep their last lines", () => {
  assert.equal(errorDetail("a\nb\nfailed here\n"), "a\nb\nfailed here");
});

test("a command killed by the time limit says so, not the last log line", () => {
  assert.equal(failureReason({ killed: true, message: "x" }, "[agent] some log", "", 300_000), "timed out after 300 s");
});

test("a failed command reports stderr over stdout noise", () => {
  assert.equal(failureReason({ message: "x" }, "[agent] some log", "invalid config", 60_000), "invalid config");
});
