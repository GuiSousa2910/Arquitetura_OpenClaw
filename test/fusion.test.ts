import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { copilotArgs, parseRun, recordRun } from "../plugin/copilot-fusion/lib.js";
import { fusionUsage } from "../server/fusion.ts";

const events = [
  { type: "session.start", data: {} },
  { type: "session.auto_mode_resolved", data: { chosenModel: "gpt-6-luna", selectionReason: "low complexity" } },
  { type: "assistant.message", data: { content: "vou ler o arquivo", toolRequests: [{}] } },
  { type: "session.usage_checkpoint", data: { totalNanoAiu: 10_000_000 } },
  { type: "assistant.message", data: { content: "pronto", toolRequests: [] } },
  { type: "session.usage_checkpoint", data: { totalNanoAiu: 50_000_000 } },
  { type: "result", sessionId: "s1", exitCode: 0 },
].map((e) => JSON.stringify(e));

test("a Fusion run yields the final answer, the chosen model and the credits spent", () => {
  assert.deepEqual(parseRun([...events, "not json"]), {
    text: "pronto",
    model: "gpt-6-luna",
    reason: "low complexity",
    credits: 0.05,
    exitCode: 0,
  });
});

test("a run with no result line counts as failed", () => {
  assert.equal(parseRun(events.slice(0, 3)).exitCode, 1);
});

test("Copilot is called read-only, whatever the prompt says", () => {
  const args = copilotArgs("--allow-all", "high", ["/home/u/projects"]);
  assert.deepEqual(args.slice(0, 2), ["--prompt", "--allow-all"]);
  assert.ok(args.includes("--deny-tool=write") && args.includes("--deny-tool=shell"));
  assert.equal(args[args.indexOf("--fusion-tier") + 1], "high");
  assert.equal(args[args.indexOf("--add-dir") + 1], "/home/u/projects");
});

test("an unknown tier is refused instead of being passed on", () => {
  assert.throws(() => copilotArgs("oi", "ultra", []), /tier/);
});

test("panel totals only count this month's Fusion runs", () => {
  const path = join(mkdtempSync(join(tmpdir(), "fusion-")), "fusion-usage.jsonl");
  const run = { tier: "high", model: "a", credits: 0.5 };
  recordRun(path, { ...run, ts: Date.parse("2026-11-30T10:00:00Z") });
  recordRun(path, { ...run, ts: Date.parse("2026-12-01T10:00:00Z") });
  recordRun(path, { ...run, model: "b", credits: 0.25, ts: Date.parse("2026-12-02T10:00:00Z") });
  writeFileSync(path, "broken\n", { flag: "a" });
  assert.deepEqual(fusionUsage(path, Date.parse("2026-12-01T00:00:00Z")), {
    runs: 2,
    credits: 0.75,
    models: { a: 1, b: 1 },
  });
  assert.deepEqual(fusionUsage(path + ".missing", 0), { runs: 0, credits: 0, models: {} });
});
