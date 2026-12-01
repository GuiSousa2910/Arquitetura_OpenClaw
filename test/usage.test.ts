import { test } from "node:test";
import assert from "node:assert/strict";
import { copilotEstimate, modelUsageRows, parseProviders } from "../server/usage.ts";

test("provider parsing tolerates missing windows", () => {
  assert.deepEqual(parseProviders({ providers: [{ provider: "openai", displayName: "OpenAI" }] }), [
    { provider: "openai", displayName: "OpenAI", windows: [], plan: undefined, error: undefined },
  ]);
  assert.deepEqual(parseProviders(null), []);
});

test("model rows are read from sessions.usage aggregates", () => {
  const rows = modelUsageRows({
    aggregates: {
      byModel: [{ provider: "github-copilot", model: "m", totals: { input: 1, output: 2, cacheRead: 3, cacheWrite: 4, totalTokens: 10, totalCost: 0.5, missingCostEntries: 0 } }],
    },
  });
  assert.deepEqual(rows, [
    { provider: "github-copilot", model: "m", input: 1, output: 2, cacheRead: 3, cacheWrite: 4, total: 10, costUsd: 0.5, missingCost: 0 },
  ]);
});

const row = (model: string, extra: object = {}) => ({
  provider: "github-copilot",
  model,
  input: 0,
  output: 0,
  cacheRead: 0,
  cacheWrite: 0,
  total: 100,
  costUsd: 0,
  missingCost: 0,
  ...extra,
});

test("Copilot credits use the cost OpenClaw calculated", () => {
  const rows = [row("a", { costUsd: 0.5 }), row("b", { costUsd: 0.25 }), row("c", { provider: "openai", costUsd: 9 })];
  assert.deepEqual(copilotEstimate(rows, {}), { credits: 75, unpriced: [] });
});

test("a configured price overrides the calculated cost and charges cache writes as input", () => {
  const rows = [row("a", { input: 500_000, cacheWrite: 500_000, output: 500_000, costUsd: 99 })];
  assert.equal(copilotEstimate(rows, { a: { input: 2, output: 8, cacheRead: 0.2 } }).credits, 600);
});

test("models without a cost are listed instead of counted as free", () => {
  const rows = [row("zero"), row("partial", { costUsd: 1, missingCost: 2 }), row("idle", { total: 0 })];
  assert.deepEqual(copilotEstimate(rows, {}), { credits: 100, unpriced: ["zero", "partial"] });
});
