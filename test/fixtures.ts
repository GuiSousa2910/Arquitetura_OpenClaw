import type { Settings } from "../server/types.ts";

export function settings(overrides: Partial<Settings> = {}): Settings {
  return {
    managed: true,
    autoFailover: true,
    threshold: 85,
    slots: [
      { id: "codex", label: "Codex", enabled: true, providers: ["openai"], acp: ["codex"] },
      { id: "copilot", label: "Copilot", enabled: true, providers: ["github-copilot"], acp: ["copilot"] },
      { id: "claude", label: "Claude", enabled: true, providers: ["anthropic"], acp: ["claude"] },
    ],
    agents: [
      { id: "main", description: "Planeja", chain: ["openai/big", "github-copilot/big"] },
      { id: "arquiteto", description: "Arquitetura", chain: ["acp:claude", "openai/big"] },
    ],
    routes: [{ task: "Arquitetura", agent: "arquiteto" }],
    copilot: { monthlyCredits: 1900, prices: {} },
    ...overrides,
  };
}
