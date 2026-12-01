import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { mkdirSync } from "node:fs";
import { applyPlan } from "../server/apply.ts";
import type { OpenClaw } from "../server/openclaw.ts";
import { planAgents } from "../server/router.ts";
import { settings } from "./fixtures.ts";

function setup() {
  const home = mkdtempSync(join(tmpdir(), "maestro-"));
  const configPath = join(home, "openclaw.json");
  writeFileSync(configPath, JSON.stringify({ agents: { entries: { main: { workspace: join(home, "ws-main") } } } }));
  const calls: string[] = [];
  const claw: OpenClaw = {
    call: async () => ({}),
    addAgent: async (id) => void calls.push("add " + id),
    patchConfig: async (patch) => void calls.push("patch " + Object.keys((patch as any).agents.entries).join(",")),
  };
  return { home, configPath, calls, claw };
}

test("apply backs up, creates missing agents, patches once and writes instructions", async () => {
  const { home, configPath, calls, claw } = setup();
  const s = settings();
  await applyPlan(claw, s, planAgents(s, new Set()), { configPath, stateDir: join(home, "state") });
  assert.deepEqual(calls, ["add arquiteto", "patch main,arquiteto"]);
  assert.equal(readdirSync(join(home, "state", "backups")).length, 1);
  assert.match(readFileSync(join(home, "ws-main", "AGENTS.md"), "utf8"), /maestro:start/);
  assert.ok(existsSync(join(home, "state", "workspaces", "arquiteto", "AGENTS.md")));
});

test("a failed patch leaves instructions untouched", async () => {
  const { home, configPath, claw } = setup();
  claw.patchConfig = async () => {
    throw new Error("invalid");
  };
  const s = settings();
  await assert.rejects(
    applyPlan(claw, s, planAgents(s, new Set()), { configPath, stateDir: join(home, "state") }),
    /invalid/,
  );
  assert.ok(!existsSync(join(home, "ws-main", "AGENTS.md")));
});

test("a newly created specialist does not keep the first-run BOOTSTRAP.md", async () => {
  const { home, configPath, claw } = setup();
  claw.addAgent = async (_id, workspace) => {
    mkdirSync(workspace, { recursive: true });
    writeFileSync(join(workspace, "BOOTSTRAP.md"), "ritual");
  };
  const s = settings();
  await applyPlan(claw, s, planAgents(s, new Set()), { configPath, stateDir: join(home, "state") });
  assert.ok(!existsSync(join(home, "state", "workspaces", "arquiteto", "BOOTSTRAP.md")));
});

test("lean context removes template files only from workspaces Maestro owns", async () => {
  const { home, configPath, claw } = setup();
  const own = join(home, "state", "workspaces", "arquiteto");
  for (const dir of [own, join(home, "ws-main")]) {
    mkdirSync(dir, { recursive: true });
    for (const file of ["SOUL.md", "IDENTITY.md", "USER.md"]) writeFileSync(join(dir, file), "template");
  }
  const s = settings();
  await applyPlan(claw, s, planAgents(s, new Set()), { configPath, stateDir: join(home, "state") });
  assert.ok(!existsSync(join(own, "SOUL.md")));
  assert.ok(!existsSync(join(own, "USER.md")));
  assert.ok(existsSync(join(home, "ws-main", "SOUL.md")));
});

test("a new specialist starts with only its role instructions, not the generic template", async () => {
  const { home, configPath, claw } = setup();
  claw.addAgent = async (_id, workspace) => {
    mkdirSync(workspace, { recursive: true });
    writeFileSync(join(workspace, "AGENTS.md"), "generic template");
  };
  const s = settings();
  await applyPlan(claw, s, planAgents(s, new Set()), { configPath, stateDir: join(home, "state") });
  const text = readFileSync(join(home, "state", "workspaces", "arquiteto", "AGENTS.md"), "utf8");
  assert.doesNotMatch(text, /generic template/);
  assert.match(text, /maestro:start/);
});
