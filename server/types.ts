/** A routing target: a model ref ("openai/gpt-6-astra") or an ACP harness ("acp:claude"). */
export type Target = string;

export interface Slot {
  id: string;
  label: string;
  enabled: boolean;
  providers: string[];
  acp: string[];
}

export interface AgentSpec {
  id: string;
  description: string;
  chain: Target[];
  /** Reasoning effort. Unset keeps the model's default. */
  effort?: string;
  /** Removes the file writing tools. Commands still go through approval. */
  readOnly?: boolean;
}

export interface Route {
  task: string;
  agent: string;
  /** Effort for this kind of task only: a thinking level, or a Fusion tier. */
  effort?: string;
}

export interface Project {
  name: string;
  path: string;
}

export interface Price {
  input: number;
  output: number;
  cacheRead: number;
}

export interface Settings {
  /** True once the user saved a configuration. Nothing is written to OpenClaw before that. */
  managed: boolean;
  autoFailover: boolean;
  /** Trim skills, tools and template files from agents to spend fewer input tokens. On unless false. */
  leanContext?: boolean;
  /** Agent asked for the plan before the work is delegated. Unset: main plans by itself. */
  planner?: string;
  projects?: Project[];
  threshold: number;
  slots: Slot[];
  agents: AgentSpec[];
  routes: Route[];
  copilot: {
    monthlyCredits: number;
    /** USD per 1M tokens, keyed by model id without the provider prefix. */
    prices: Record<string, Price>;
  };
}

export interface UsageWindow {
  label: string;
  usedPercent: number;
  resetAt?: number;
  resetText?: string;
}

export interface ProviderUsage {
  provider: string;
  displayName: string;
  windows: UsageWindow[];
  plan?: string;
  error?: string;
}

export interface AgentPlan {
  id: string;
  description: string;
  effort?: string;
  readOnly?: boolean;
  /** Targets in the order they should be tried right now. */
  chain: Target[];
  /** Model refs only, same order: what OpenClaw receives as primary and fallbacks. */
  models: string[];
}
