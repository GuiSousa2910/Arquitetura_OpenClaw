import type { AgentPlan, ProviderUsage, Settings, Slot, Target } from "./types.ts";

const ALIASES: Record<string, string> = { "openai-codex": "openai", "copilot-fusion": "github-copilot" };

export function slotOf(target: Target, slots: Slot[]): Slot | undefined {
  if (target.startsWith("acp:")) return slots.find((s) => s.acp.includes(target.slice(4)));
  const provider = target.slice(0, target.indexOf("/"));
  return slots.find((s) => s.providers.includes(ALIASES[provider] ?? provider));
}

export function exhaustedSlots(usage: ProviderUsage[], settings: Settings): Set<string> {
  const exhausted = new Set<string>();
  for (const entry of usage) {
    if (!entry.windows.some((w) => w.usedPercent >= settings.threshold)) continue;
    const provider = ALIASES[entry.provider] ?? entry.provider;
    const slot = settings.slots.find((s) => s.providers.includes(provider));
    if (slot) exhausted.add(slot.id);
  }
  return exhausted;
}

/** Drops disabled subscriptions and pushes exhausted ones to the end, keeping the configured order otherwise. */
export function effectiveChain(chain: Target[], settings: Settings, exhausted: Set<string>): Target[] {
  const enabled = chain.filter((t) => slotOf(t, settings.slots)?.enabled !== false);
  const spent = (t: Target) => exhausted.has(slotOf(t, settings.slots)?.id ?? "");
  return [...enabled.filter((t) => !spent(t)), ...enabled.filter(spent)];
}

export function planAgents(settings: Settings, exhausted: Set<string>): AgentPlan[] {
  return settings.agents.map((agent) => {
    const chain = effectiveChain(agent.chain, settings, exhausted);
    const models = chain.filter((t) => !t.startsWith("acp:"));
    return { id: agent.id, description: agent.description, effort: agent.effort, readOnly: agent.readOnly, chain, models };
  });
}

export interface AgentPatch {
  model?: { primary: string; fallbacks: string[] };
  subagents?: { allowAgents: string[] };
  skills?: string[] | null;
  tools?: { profile?: string | null; allow?: string[] | null; deny?: string[] | null } | null;
  thinkingDefault?: string | null;
}

// Tool schemas and skill lists are resent on every request, so each agent carries only what its role uses.
const SPECIALIST_TOOLS = { profile: "coding", allow: ["group:fs", "group:runtime", "group:web"] };
const WRITE_TOOLS = ["write", "edit", "apply_patch"];
const MAIN_TOOLS = {
  profile: "coding",
  allow: ["group:fs", "group:runtime", "group:web", "group:sessions", "group:memory", "ask_user"],
};

export function buildConfigPatch(plan: AgentPlan[], lean: boolean) {
  const entries: Record<string, AgentPatch> = {};
  for (const agent of plan) {
    const patch: AgentPatch = {};
    const [primary, ...fallbacks] = agent.models;
    if (primary) patch.model = { primary, fallbacks };
    if (agent.id === "main") {
      patch.subagents = { allowAgents: plan.filter((a) => a.id !== "main").map((a) => a.id) };
    }
    // null deletes the key in `openclaw config patch`, restoring the defaults
    patch.skills = lean ? [] : null;
    // a CLI backend brings its own tools and cannot enforce OpenClaw's list
    const cli = primary?.startsWith("copilot-fusion/"); // Fusion is read-only on its own
    const allowed = lean && !cli ? (agent.id === "main" ? MAIN_TOOLS : SPECIALIST_TOOLS) : undefined;
    const deny = agent.readOnly && !cli ? WRITE_TOOLS : null;
    patch.tools = allowed || deny ? { profile: null, allow: null, ...allowed, deny } : null;
    patch.thinkingDefault = agent.effort ?? null;
    entries[agent.id] = patch;
  }
  return { agents: { defaults: { subagents: { maxSpawnDepth: 2 } }, entries } };
}

// OpenAI tiers from most to least capable: astra, sol, terra, luna.
const OPENAI_TOP = [/^openai\/gpt-[\d.]+-astra$/, /^openai\/gpt-[\d.]+(-codex|-sol)?$/];
const OPENAI_CODE = [/^openai\/(?!.*spark).*codex/, /^openai\/gpt-[\d.]+-sol$/, ...OPENAI_TOP];
const OPENAI_LIGHT = [/^openai\/.*(luna|mini|nano|spark)/];
const COPILOT_TOP = [/^github-copilot\/claude-opus/, /^github-copilot\/gpt-.*sol/, /^github-copilot\/claude-sonnet/, /^github-copilot\/gpt-[\d.]+$/];
const COPILOT_MID = [/^github-copilot\/claude-sonnet/, /^github-copilot\/gpt-(?!.*(mini|nano|luna))/];
// Planning runs on every request, so it stays off Opus: Copilot bills by token.
const COPILOT_PLAN = [/^github-copilot\/gpt-[\d.]+-sol$/, /^github-copilot\/claude-sonnet/];
const COPILOT_LIGHT = [
  /^github-copilot\/claude-haiku/,
  /^github-copilot\/.*luna/,
  /^github-copilot\/.*(mini|nano)/,
  /^github-copilot\/.*flash/,
];

const CLAUDE_TOP = [/^anthropic\/claude-opus/];
const CLAUDE_MID = [/^anthropic\/claude-sonnet/];

const PREFERENCES: Record<string, (RegExp[] | string)[]> = {
  // main runs on every request: Sol spares the subscription quota that Astra would drain
  main: [OPENAI_CODE, COPILOT_PLAN],
  arquiteto: [CLAUDE_TOP, "acp:claude", OPENAI_TOP, COPILOT_TOP],
  backend: [OPENAI_CODE, COPILOT_MID],
  frontend: [COPILOT_MID, OPENAI_CODE],
  testes: [COPILOT_LIGHT, OPENAI_LIGHT],
  revisor: [CLAUDE_MID, "acp:claude", COPILOT_MID, OPENAI_CODE],
  rapido: [OPENAI_LIGHT, COPILOT_LIGHT],
  fusion: [[/^copilot-fusion\/high$/], COPILOT_PLAN],
};

/** Starting chains built from the models the connected accounts really expose. */
export function suggestChains(catalog: string[]): Record<string, Target[]> {
  const newestFirst = [...catalog].sort((a, b) => b.localeCompare(a, "en", { numeric: true }));
  const pick = (patterns: RegExp[]) => {
    for (const pattern of patterns) {
      const found = newestFirst.find((model) => pattern.test(model));
      if (found) return found;
    }
    return undefined;
  };
  return Object.fromEntries(
    Object.entries(PREFERENCES).map(([agent, wanted]) => {
      const chain = wanted.map((w) => (typeof w === "string" ? w : pick(w))).filter((t): t is string => !!t);
      const registered = chain.some((t) => t.startsWith("anthropic/"));
      return [agent, [...new Set(chain)].filter((t) => !(registered && t === "acp:claude"))];
    }),
  );
}
