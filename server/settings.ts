import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { validateProjects } from "./projects.ts";
import type { Settings } from "./types.ts";

export class ValidationError extends Error {}

export const EFFORTS = ["off", "minimal", "low", "medium", "high", "xhigh", "adaptive", "max", "ultra"];
const AGENT_ID = /^[a-z][a-z0-9-]{0,30}$/;
const TARGET = /^(acp:[a-z0-9-]+|[a-z0-9-]+\/[A-Za-z0-9._:/~-]+)$/;

export function defaultSettings(): Settings {
  const agent = (id: string, description: string) => ({ id, description, chain: [] });
  return {
    managed: false,
    autoFailover: true,
    threshold: 85,
    slots: [
      { id: "codex", label: "Codex (ChatGPT)", enabled: true, providers: ["openai"], acp: ["codex"] },
      { id: "copilot", label: "GitHub Copilot", enabled: true, providers: ["github-copilot"], acp: ["copilot"] },
      { id: "claude", label: "Claude (temporário)", enabled: true, providers: ["anthropic"], acp: ["claude"] },
    ],
    agents: [
      agent("main", "Maestro: entende o pedido, planeja, divide em subtarefas e delega. Não implementa."),
      agent("arquiteto", "Arquitetura, decisões de design e revisão de planos. Só leitura e análise."),
      agent("backend", "Implementação de backend, APIs, banco de dados e integrações."),
      agent("frontend", "Interfaces, componentes, CSS e acessibilidade."),
      agent("testes", "Escreve e executa testes, reproduz bugs e relata falhas."),
      agent("revisor", "Revisa o código de outro agente, de preferência com outra família de modelo."),
      agent("rapido", "Tarefas triviais: commits, documentação curta, resumos e renomeações."),
    ],
    routes: [
      { task: "Trivial (commit, doc curta, resumo, renomear)", agent: "rapido" },
      { task: "Arquitetura, decisão difícil ou pedido ambíguo", agent: "arquiteto" },
      { task: "Backend, API ou banco de dados", agent: "backend" },
      { task: "Frontend ou interface", agent: "frontend" },
      { task: "Testes e reprodução de bugs", agent: "testes" },
      { task: "Revisão de código", agent: "revisor" },
    ],
    copilot: { monthlyCredits: 1900, prices: {} },
  };
}

function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new ValidationError(message);
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isStrings = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === "string");
const isLine = (v: unknown): v is string => typeof v === "string" && !/[\r\n]/.test(v) && v.length <= 300;
const isAmount = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0;

export function validateSettings(input: unknown): Settings {
  check(isRecord(input), "settings must be an object");
  const s = input as unknown as Settings;
  check(typeof s.managed === "boolean" && typeof s.autoFailover === "boolean", "managed and autoFailover must be boolean");
  check(s.leanContext === undefined || typeof s.leanContext === "boolean", "leanContext must be boolean");
  check(Number.isInteger(s.threshold) && s.threshold >= 1 && s.threshold <= 100, "threshold must be 1-100");
  check(Array.isArray(s.slots), "slots must be a list");
  for (const slot of s.slots) {
    check(isRecord(slot) && isLine(slot.id) && isLine(slot.label) && typeof slot.enabled === "boolean", "invalid slot");
    check(isStrings(slot.providers) && isStrings(slot.acp), "invalid slot providers");
  }
  check(Array.isArray(s.agents), "agents must be a list");
  const ids = new Set<string>();
  for (const agent of s.agents) {
    check(isRecord(agent) && typeof agent.id === "string" && AGENT_ID.test(agent.id), "invalid agent id");
    check(!ids.has(agent.id), `duplicated agent id ${agent.id}`);
    ids.add(agent.id);
    check(isLine(agent.description), `invalid description for ${agent.id}`);
    check(agent.readOnly === undefined || typeof agent.readOnly === "boolean", `invalid readOnly for ${agent.id}`);
    check(agent.effort === undefined || EFFORTS.includes(agent.effort), `invalid effort for ${agent.id}`);
    check(isStrings(agent.chain) && agent.chain.every((t) => TARGET.test(t)), `invalid target for ${agent.id}`);
  }
  check(ids.has("main"), "the main agent is required");
  check(Array.isArray(s.routes), "routes must be a list");
  for (const route of s.routes) {
    check(isRecord(route) && isLine(route.task) && route.task.trim() !== "" && ids.has(route.agent), "invalid route");
    check(route.effort === undefined || [...EFFORTS, "standard"].includes(route.effort), "invalid route effort");
  }
  check(s.planner === undefined || ids.has(s.planner), "invalid planner");
  check(s.projects === undefined || Array.isArray(s.projects), "projects must be a list");
  try {
    validateProjects(s.projects ?? []);
  } catch (error) {
    throw new ValidationError((error as Error).message);
  }
  check(isRecord(s.copilot) && isAmount(s.copilot.monthlyCredits) && isRecord(s.copilot.prices), "invalid copilot block");
  for (const price of Object.values(s.copilot.prices)) {
    check(isRecord(price) && isAmount(price.input) && isAmount(price.output) && isAmount(price.cacheRead), "invalid price");
  }
  return s;
}

export function loadSettings(path: string): Settings {
  if (!existsSync(path)) return defaultSettings();
  return validateSettings(JSON.parse(readFileSync(path, "utf8")));
}

export function saveSettings(path: string, settings: Settings): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(`${path}.tmp`, `${JSON.stringify(settings, null, 2)}\n`, { mode: 0o600 });
  renameSync(`${path}.tmp`, path);
}
