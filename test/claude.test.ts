import { test } from "node:test";
import assert from "node:assert/strict";
import { parseClaudeUsage } from "../server/claude.ts";

test("the official /usage text becomes quota windows", () => {
  const text = `You are currently using your subscription to power your Claude Code usage

Current session: 63% used · resets Dec 1, 1:10am (America/Sao_Paulo)
Current week (all models): 45% used · resets Dec 3, 1am (America/Sao_Paulo)
`;
  assert.deepEqual(parseClaudeUsage(text), {
    provider: "anthropic",
    displayName: "Claude",
    windows: [
      { label: "da sessão", usedPercent: 63, resetText: "Dec 1, 1:10am (America/Sao_Paulo)" },
      { label: "da semana (all models)", usedPercent: 45, resetText: "Dec 3, 1am (America/Sao_Paulo)" },
    ],
  });
});

test("unexpected output is reported as an error, never as free quota", () => {
  const result = parseClaudeUsage("Please log in");
  assert.deepEqual(result.windows, []);
  assert.match(result.error ?? "", /não reconhecida/);
});
