import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, cpSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";

// OpenClaw runs plugins from a copy under node_modules, with `copilot` found on PATH.
function install(events: object[]) {
  const home = mkdtempSync(join(tmpdir(), "runner-"));
  const plugin = join(home, "node_modules", "copilot-fusion");
  cpSync(join(import.meta.dirname, "..", "plugin", "copilot-fusion"), plugin, { recursive: true });
  const lines = events.map((e) => JSON.stringify(e)).join("\\n");
  writeFileSync(join(home, "copilot"), `#!/bin/sh\nprintf '%b\\n' '${lines.replaceAll("\\\\n", "\\n")}'\n`);
  chmodSync(join(home, "copilot"), 0o755);
  const run = (input: string) =>
    spawnSync(process.execPath, [join(plugin, "runner.js"), "--tier", "high"], {
      input,
      encoding: "utf8",
      env: { ...process.env, PATH: `${home}${delimiter}${process.env.PATH}`, MAESTRO_STATE_DIR: join(home, "state") },
    });
  return { home, run };
}

test("the installed runner prints only the answer and logs the credits", () => {
  const { home, run } = install([
    { type: "session.auto_mode_resolved", data: { chosenModel: "m1" } },
    { type: "assistant.message", data: { content: "pronto" } },
    { type: "session.usage_checkpoint", data: { totalNanoAiu: 80_000_000 } },
    { type: "result", exitCode: 0 },
  ]);
  const result = run("oi");
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, "pronto");
  const logged = JSON.parse(readFileSync(join(home, "state", "fusion-usage.jsonl"), "utf8"));
  assert.equal(logged.credits, 0.08);
  assert.equal(logged.model, "m1");
});

test("a failed Copilot run exits non-zero so OpenClaw moves to the fallback model", () => {
  const result = install([{ type: "result", exitCode: 1 }]).run("oi");
  assert.equal(result.status, 1);
  assert.equal(result.stdout, "");
});
