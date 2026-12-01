import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildApp } from "../server/app.ts";
import { Maestro } from "../server/maestro.ts";
import type { OpenClaw } from "../server/openclaw.ts";
import type { ProviderUsage } from "../server/types.ts";
import { settings } from "./fixtures.ts";

function setup(usedPercent = 0, claudeUsage?: () => Promise<ProviderUsage>) {
  const home = mkdtempSync(join(tmpdir(), "maestro-"));
  const configPath = join(home, "openclaw.json");
  writeFileSync(configPath, "{}");
  const patches: any[] = [];
  const state: { usedPercent: number; failing?: boolean; resetAt?: number } = { usedPercent };
  const claw: OpenClaw = {
    call: async (method) =>
      method === "usage.status"
        ? {
            providers: [
              state.failing
                ? { provider: "openai", displayName: "OpenAI", windows: [], error: "Timeout" }
                : {
                    provider: "openai",
                    displayName: "OpenAI",
                    windows: [{ label: "5h", usedPercent: state.usedPercent, resetAt: state.resetAt }],
                  },
            ],
          }
        : {},
    addAgent: async () => {},
    patchConfig: async (p) => void patches.push(p),
  };
  const maestro = new Maestro(claw, { configPath, stateDir: join(home, "state") }, { claudeUsage });
  return { app: buildApp(maestro, { port: 5180 }), maestro, patches, state, configPath };
}
const host = { host: "127.0.0.1:5180" };

test("rejects foreign Host headers (DNS rebinding)", async () => {
  const { app } = setup();
  const res = await app.inject({ url: "/api/state", headers: { host: "evil.example:5180" } });
  assert.equal(res.statusCode, 403);
});

test("rejects cross-origin writes", async () => {
  const { app } = setup();
  const res = await app.inject({
    method: "PUT",
    url: "/api/settings",
    headers: { ...host, origin: "https://evil.example" },
    payload: settings(),
  });
  assert.equal(res.statusCode, 403);
});

test("saving settings marks them managed and applies them", async () => {
  const { app, patches } = setup();
  const res = await app.inject({ method: "PUT", url: "/api/settings", headers: host, payload: settings({ managed: false }) });
  assert.equal(res.statusCode, 200);
  assert.equal(res.json().settings.managed, true);
  assert.equal(patches.length, 1);
});

test("invalid settings return 400 and change nothing", async () => {
  const { app, patches } = setup();
  const res = await app.inject({ method: "PUT", url: "/api/settings", headers: host, payload: { threshold: 5 } });
  assert.equal(res.statusCode, 400);
  assert.equal(patches.length, 0);
});

test("tick never writes before the user saved a configuration", async () => {
  const { maestro, patches } = setup(99);
  await maestro.tick();
  assert.equal(patches.length, 0);
});

test("tick re-applies only when the quota state changes the order", async () => {
  const { maestro, patches, state } = setup(10);
  await maestro.save(settings());
  await maestro.tick();
  assert.equal(patches.length, 1);
  state.usedPercent = 90;
  await maestro.tick();
  await maestro.tick();
  assert.equal(patches.length, 2);
  assert.equal(patches[1].agents.entries.main.model.primary, "github-copilot/big");
});

test("a quota reading that times out does not undo the failover", async () => {
  const { maestro, patches, state } = setup(90);
  await maestro.save(settings());
  state.failing = true;
  await maestro.tick();
  assert.deepEqual(maestro.state().exhausted, ["codex"]);
  assert.equal(patches.length, 1);
});

test("an expired quota window is forgotten even if the next reading fails", async () => {
  const { maestro, state } = setup(90);
  state.resetAt = Date.now() - 1000;
  await maestro.refreshUsage();
  state.failing = true;
  await maestro.refreshUsage();
  assert.deepEqual(maestro.state().exhausted, []);
});

test("changing the lean context switch counts as a change to apply", async () => {
  const { maestro, patches } = setup(10);
  await maestro.save(settings());
  await maestro.save(settings({ leanContext: false }));
  assert.equal(patches.length, 2);
  assert.equal(patches[1].agents.entries.main.tools, null);
});

test("an ACP session is not labelled with the default model it never used", async () => {
  const { app, maestro } = setup();
  maestro.claw.call = async () => ({
    sessions: [{ key: "agent:main:acp:abc", modelProvider: "openai", model: "big", agentRuntime: { id: "acpx" } }],
  });
  const [session] = (await app.inject({ url: "/api/sessions", headers: host })).json().sessions;
  assert.equal(session.model, "programa externo (ACP)");
  assert.equal(session.kind, "acp");
});

test("the catalog offers Fusion only when its plugin is enabled", async () => {
  const { app, maestro, configPath } = setup();
  maestro.claw.call = async () => ({ models: [{ provider: "openai", id: "big" }] });
  const refs = async () =>
    (await app.inject({ url: "/api/catalog", headers: host })).json().models.map((m: { ref: string }) => m.ref);
  assert.deepEqual(await refs(), ["openai/big"]);
  writeFileSync(configPath, JSON.stringify({ plugins: { entries: { "copilot-fusion": { enabled: true } } } }));
  assert.deepEqual(await refs(), ["openai/big", "copilot-fusion/standard", "copilot-fusion/high", "copilot-fusion/max"]);
});

test("effort levels come from OpenClaw, per agent", async () => {
  const { app, maestro } = setup();
  maestro.claw.call = async () => ({
    agents: [{ id: "main", thinkingDefault: "medium", thinkingLevels: [{ id: "low" }, { id: "medium" }] }],
  });
  const body = (await app.inject({ url: "/api/levels", headers: host })).json();
  assert.deepEqual(body, { agents: { main: { current: "medium", levels: ["low", "medium"] } } });
});

test("models of external ACP programs are not offered as agent models", async () => {
  const { app, maestro } = setup();
  maestro.claw.call = async () => ({
    models: [{ provider: "acp-copilot", id: "auto" }, { provider: "github-copilot", id: "m" }],
  });
  const body = (await app.inject({ url: "/api/catalog", headers: host })).json();
  assert.deepEqual(body.models.map((m: { ref: string }) => m.ref), ["github-copilot/m"]);
});

test("Claude quota from the official program joins the others and can trigger failover", async () => {
  const { maestro } = setup(10, async () => ({
    provider: "anthropic",
    displayName: "Claude",
    windows: [{ label: "s", usedPercent: 95 }],
  }));
  await maestro.refreshUsage();
  assert.deepEqual(maestro.state().providers.map((p) => p.provider), ["openai", "anthropic"]);
  assert.deepEqual(maestro.state().exhausted, ["claude"]);
});

test("Windows project paths are stored converted and given to Fusion as readable folders", async () => {
  const { maestro, patches, configPath } = setup(10);
  writeFileSync(configPath, JSON.stringify({ plugins: { entries: { "copilot-fusion": { enabled: true } } } }));
  await maestro.save(settings({ projects: [{ name: "Loja", path: "C:\\Users\\u\\Loja" }] }));
  assert.equal(maestro.settings().projects?.[0].path, "/mnt/c/Users/u/Loja");
  const folders = patches[0].plugins.entries["copilot-fusion"].config.directories;
  assert.ok(folders.includes("/mnt/c/Users/u/Loja"));
});
