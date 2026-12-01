import { test } from "node:test";
import assert from "node:assert/strict";
import { renderRoleBlock, renderRoutingBlock, upsertManagedBlock } from "../server/routing-doc.ts";
import { planAgents } from "../server/router.ts";
import { settings } from "./fixtures.ts";

test("routing block tells main to use the ACP harness when it is first", () => {
  const s = settings();
  const block = renderRoutingBlock(s, planAgents(s, new Set()));
  assert.match(block, /Arquitetura.*sessions_spawn.*runtime: "acp".*agentId: "claude"/);
});

test("routing block falls back to the subagent when the harness is exhausted", () => {
  const s = settings();
  const block = renderRoutingBlock(s, planAgents(s, new Set(["claude"])));
  assert.match(block, /Arquitetura.*agentId: "arquiteto"/);
  assert.doesNotMatch(block, /Arquitetura.*runtime: "acp"/);
});

test("upsert appends once, then replaces only the managed block", () => {
  const first = upsertManagedBlock("# Meu texto\n", "um-bloco");
  const second = upsertManagedBlock(first + "\nrodapé\n", "dois-bloco");
  assert.ok(second.startsWith("# Meu texto\n"));
  assert.ok(second.includes("dois-bloco"));
  assert.ok(!second.includes("um-bloco"));
  assert.ok(second.includes("rodapé"));
  assert.equal(second.split("<!-- maestro:start -->").length, 2);
});

test("routing block states which subscriptions are on, including the temporary note", () => {
  const s = settings();
  s.slots[2].label = "Claude (temporário)";
  s.slots[1].enabled = false;
  const block = renderRoutingBlock(s, planAgents(s, new Set()));
  assert.match(block, /Assinaturas ligadas: Codex, Claude \(temporário\)\./);
});

const block = (s: ReturnType<typeof settings>) => renderRoutingBlock(s, planAgents(s, new Set()));

test("a task with its own effort passes it to the delegated run", () => {
  const s = settings();
  s.agents.push({ id: "backend", description: "", chain: ["openai/big"] });
  s.routes = [{ task: "API", agent: "backend", effort: "xhigh" }];
  assert.match(block(s), /API: sessions_spawn\(\{ agentId: "backend", thinking: "xhigh" \}\)/);
});

test("on the Fusion agent the task effort picks the Fusion tier", () => {
  const s = settings();
  s.agents.push({ id: "fusion", description: "", chain: ["copilot-fusion/high"] });
  s.routes = [{ task: "Decisão", agent: "fusion", effort: "max" }];
  assert.match(block(s), /Decisão: sessions_spawn\(\{ agentId: "fusion", model: "copilot-fusion\/max" \}\)/);
});

test("a chosen planner is asked for the plan before the work is delegated", () => {
  const s = settings({ planner: "arquiteto" });
  assert.match(block(s), /peça primeiro o plano.*agentId: "claude"/);
  assert.doesNotMatch(block(settings()), /peça primeiro o plano/);
});

test("registered projects are listed with the folder each delegated run must use", () => {
  const s = settings({ projects: [{ name: "Loja", path: "/mnt/c/Users/u/Documents/Loja" }] });
  const text = block(s);
  assert.match(text, /- Loja: \/mnt\/c\/Users\/u\/Documents\/Loja/);
  assert.match(text, /cwd/);
  assert.match(text, /um subagente por projeto/);
});

test("a read-only agent is told so, and the router knows not to ask it to write", () => {
  const s = settings();
  s.agents[1].readOnly = true;
  const plan = planAgents(s, new Set());
  assert.match(renderRoleBlock(plan[1]), /somente leitura/i);
  assert.match(renderRoutingBlock(s, plan), /Arquitetura.*somente leitura/);
});
