import { test } from "node:test";
import assert from "node:assert/strict";
import { buildConfigPatch, effectiveChain, exhaustedSlots, planAgents, suggestChains } from "../server/router.ts";
import { settings } from "./fixtures.ts";

const usage = (provider: string, usedPercent: number) => ({
  provider,
  displayName: provider,
  windows: [{ label: "5h", usedPercent }],
});

test("slot is exhausted when any window reaches the threshold", () => {
  const s = settings();
  assert.deepEqual([...exhaustedSlots([usage("openai", 85)], s)], ["codex"]);
  assert.deepEqual([...exhaustedSlots([usage("openai", 84.9)], s)], []);
});

test("legacy openai-codex usage counts against the Codex slot", () => {
  assert.deepEqual([...exhaustedSlots([usage("openai-codex", 99)], settings())], ["codex"]);
});

test("exhausted slots move to the end, keeping relative order", () => {
  const chain = ["openai/a", "github-copilot/b", "openai/c", "acp:claude"];
  assert.deepEqual(effectiveChain(chain, settings(), new Set(["codex"])), [
    "github-copilot/b",
    "acp:claude",
    "openai/a",
    "openai/c",
  ]);
});

test("disabled slot is removed from every chain, including its ACP harness", () => {
  const s = settings();
  s.slots[2].enabled = false;
  assert.deepEqual(effectiveChain(["acp:claude", "anthropic/x", "openai/a"], s, new Set()), ["openai/a"]);
});

test("plan keeps ACP targets in the chain but not in the model list", () => {
  const plan = planAgents(settings(), new Set());
  assert.deepEqual(plan[1].chain, ["acp:claude", "openai/big"]);
  assert.deepEqual(plan[1].models, ["openai/big"]);
});

test("config patch sets primary and fallbacks, and lets main spawn the others", () => {
  const patch = buildConfigPatch(planAgents(settings(), new Set()), true);
  assert.deepEqual(patch.agents.entries.main.model, { primary: "openai/big", fallbacks: ["github-copilot/big"] });
  // OpenClaw rejects maxSpawnDepth on a single agent: it only exists under agents.defaults.
  assert.deepEqual(patch.agents.entries.main.subagents, { allowAgents: ["arquiteto"] });
  assert.deepEqual(patch.agents.defaults, { subagents: { maxSpawnDepth: 2 } });
  assert.deepEqual(patch.agents.entries.arquiteto.model, { primary: "openai/big", fallbacks: [] });
});

test("agent with no model left is not patched", () => {
  const s = settings({
    agents: [
      { id: "main", description: "", chain: ["openai/big"] },
      { id: "x", description: "", chain: ["acp:claude"] },
    ],
  });
  assert.equal(buildConfigPatch(planAgents(s, new Set()), true).agents.entries.x.model, undefined);
});

test("suggested chains only use models present in the catalog", () => {
  const catalog = [
    "openai/gpt-6-astra",
    "openai/gpt-6-luna",
    "github-copilot/claude-sonnet-5",
    "github-copilot/claude-haiku-4.5",
  ];
  const chains = suggestChains(catalog);
  for (const chain of Object.values(chains)) {
    for (const target of chain) assert.ok(target.startsWith("acp:") || catalog.includes(target), target);
  }
  assert.equal(chains.main[0], "openai/gpt-6-astra");
  assert.equal(chains.frontend[0], "github-copilot/claude-sonnet-5");
  assert.equal(chains.arquiteto[0], "acp:claude");
  assert.equal(chains.rapido[0], "openai/gpt-6-luna");
});

// Names exposed by a real Copilot Enterprise account.
const COPILOT = [
  "claude-opus-5.5", "claude-sonnet-5.5", "claude-sonnet-5", "claude-haiku-4.5", "claude-haiku-5.5",
  "gpt-5.6-sol", "gpt-5.6-luna", "gpt-5.3-codex", "gemini-3.8-flash", "gpt-6-astra", "gpt-6-luna",
  "gpt-6-sol", "gpt-6.1-sol", "gpt-6.2-astra", "gpt-6.2-sol", "mai-code-2", "mai-code-2-flash",
].map((id) => `github-copilot/${id}`);

test("Opus is only suggested for architecture, and light work goes to Haiku", () => {
  const chains = suggestChains(COPILOT);
  assert.deepEqual(chains.main, ["github-copilot/gpt-6.2-sol"]);
  assert.deepEqual(chains.arquiteto, ["acp:claude", "github-copilot/claude-opus-5.5"]);
  assert.equal(chains.frontend[0], "github-copilot/claude-sonnet-5.5");
  assert.equal(chains.testes[0], "github-copilot/claude-haiku-5.5");
  assert.equal(chains.rapido[0], "github-copilot/claude-haiku-5.5");
});

test("OpenAI tiers: Sol plans and implements, Astra is for architecture, Luna handles light work", () => {
  const catalog = [
    "gpt-6-astra", "gpt-6.2-sol", "gpt-6.2-astra", "gpt-6-luna", "gpt-6.1-sol",
    "gpt-6.1-terra", "gpt-6-sol", "gpt-5.6-sol", "gpt-5.6-luna",
  ].map((id) => `openai/${id}`);
  const chains = suggestChains(catalog);
  assert.deepEqual(chains.main, ["openai/gpt-6.2-sol"]);
  assert.equal(chains.arquiteto[1], "openai/gpt-6.2-astra");
  assert.deepEqual(chains.backend, ["openai/gpt-6.2-sol"]);
  assert.deepEqual(chains.frontend, ["openai/gpt-6.2-sol"]);
  assert.deepEqual(chains.testes, ["openai/gpt-6-luna"]);
});

test("lean context strips skills and heavy tools from specialists", () => {
  const { entries } = buildConfigPatch(planAgents(settings(), new Set()), true).agents;
  assert.deepEqual(entries.arquiteto.skills, []);
  assert.deepEqual(entries.arquiteto.tools, { profile: "coding", allow: ["group:fs", "group:runtime", "group:web"], deny: null });
  // main only plans and delegates: it keeps the session tools and drops the rest
  assert.deepEqual(entries.main.skills, []);
  assert.ok(entries.main.tools?.allow?.includes("group:sessions"));
  assert.ok(!entries.arquiteto.tools?.allow?.includes("group:sessions"));
});

test("turning lean context off removes the restrictions", () => {
  const { entries } = buildConfigPatch(planAgents(settings(), new Set()), false).agents;
  assert.equal(entries.arquiteto.skills, null);
  assert.equal(entries.arquiteto.tools, null);
  assert.equal(entries.main.tools, null);
  assert.equal(entries.main.skills, null);
});

test("Fusion belongs to the Copilot subscription: its quota and its switch apply", () => {
  assert.deepEqual(effectiveChain(["copilot-fusion/high", "openai/a"], settings(), new Set(["copilot"])), [
    "openai/a",
    "copilot-fusion/high",
  ]);
  const off = settings();
  off.slots[1].enabled = false;
  assert.deepEqual(effectiveChain(["copilot-fusion/high", "openai/a"], off, new Set()), ["openai/a"]);
});

test("each agent's effort is written to OpenClaw, and unset effort restores the default", () => {
  const s = settings();
  s.agents[1].effort = "high";
  const { entries } = buildConfigPatch(planAgents(s, new Set()), true).agents;
  assert.equal(entries.arquiteto.thinkingDefault, "high");
  assert.equal(entries.main.thinkingDefault, null);
});

test("an agent running on Fusion gets no tool restriction, which a CLI backend cannot enforce", () => {
  const s = settings();
  s.agents[1].chain = ["copilot-fusion/high"];
  assert.equal(buildConfigPatch(planAgents(s, new Set()), true).agents.entries.arquiteto.tools, null);
});

test("suggestions put the fusion agent on Fusion when it is installed", () => {
  const catalog = ["copilot-fusion/high", "github-copilot/gpt-6.2-sol"];
  assert.deepEqual(suggestChains(catalog).fusion, catalog);
  assert.equal(suggestChains(catalog).main[0], "github-copilot/gpt-6.2-sol");
});

test("a read-only agent loses every file writing tool, with or without lean context", () => {
  const s = settings();
  s.agents[1].readOnly = true;
  const lean = buildConfigPatch(planAgents(s, new Set()), true).agents.entries.arquiteto.tools;
  assert.deepEqual(lean?.deny, ["write", "edit", "apply_patch"]);
  assert.equal(lean?.profile, "coding");
  // null removes what an earlier patch left behind, since objects are merged
  assert.deepEqual(buildConfigPatch(planAgents(s, new Set()), false).agents.entries.arquiteto.tools, {
    profile: null,
    allow: null,
    deny: ["write", "edit", "apply_patch"],
  });
});
