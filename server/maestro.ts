import { readFileSync } from "node:fs";
import { join } from "node:path";
import JSON5 from "json5";
import { applyPlan, type Paths } from "./apply.ts";
import { validateProjects } from "./projects.ts";
import { FUSION_PLUGIN, fusionUsage } from "./fusion.ts";
import { History } from "./history.ts";
import type { OpenClaw } from "./openclaw.ts";
import { exhaustedSlots, planAgents } from "./router.ts";
import { renderRoutingBlock } from "./routing-doc.ts";
import { loadSettings, saveSettings, validateSettings } from "./settings.ts";
import type { ProviderUsage, Settings } from "./types.ts";
import { keepKnownWindows, parseProviders } from "./usage.ts";

export class Maestro {
  readonly claw: OpenClaw;
  readonly history: History;
  #paths: Paths;
  #providers: ProviderUsage[] = [];
  #applied = "";
  #queue: Promise<unknown> = Promise.resolve();
  lastError: string | null = null;
  lastAppliedAt: number | null = null;

  #claudeUsage?: () => Promise<ProviderUsage>;

  constructor(claw: OpenClaw, paths: Paths, options: { claudeUsage?: () => Promise<ProviderUsage> } = {}) {
    this.#claudeUsage = options.claudeUsage;
    this.claw = claw;
    this.#paths = paths;
    this.history = new History(join(paths.stateDir, "history.sqlite"));
  }

  get settingsPath(): string {
    return join(this.#paths.stateDir, "maestro.json");
  }

  fusionEnabled(): boolean {
    const config = JSON5.parse(readFileSync(this.#paths.configPath, "utf8"));
    return config?.plugins?.entries?.[FUSION_PLUGIN]?.enabled === true;
  }

  fusionUsage(since: number) {
    return fusionUsage(join(this.#paths.stateDir, "fusion-usage.jsonl"), since);
  }

  settings(): Settings {
    return loadSettings(this.settingsPath);
  }

  /** Latest provider quotas. Keeps the previous reading if the gateway cannot answer. */
  async refreshUsage(): Promise<ProviderUsage[]> {
    try {
      const next = parseProviders(await this.claw.call("usage.status"));
      this.#providers = keepKnownWindows(await this.#withClaude(next), this.#providers);
      this.lastError = null;
    } catch (error) {
      this.lastError = (error as Error).message;
    }
    return this.#providers;
  }

  /** OpenClaw does not read the quota of a Claude CLI login, so it comes from the program itself. */
  async #withClaude(providers: ProviderUsage[]): Promise<ProviderUsage[]> {
    const on = this.settings().slots.some((s) => s.enabled && s.providers.includes("anthropic"));
    const reported = providers.some((p) => p.provider === "anthropic" && p.windows.length > 0);
    if (!this.#claudeUsage || !on || reported) return providers;
    return [...providers.filter((p) => p.provider !== "anthropic"), await this.#claudeUsage()];
  }

  state() {
    const settings = this.settings();
    const exhausted = exhaustedSlots(this.#providers, settings);
    return {
      settings,
      plan: planAgents(settings, exhausted),
      exhausted: [...exhausted],
      providers: this.#providers,
      lastAppliedAt: this.lastAppliedAt,
      lastError: this.lastError,
    };
  }

  async save(input: unknown) {
    const valid = validateSettings(input);
    const settings = { ...valid, managed: true, projects: validateProjects(valid.projects ?? []) };
    saveSettings(this.settingsPath, settings);
    await this.refreshUsage();
    await this.apply();
    return this.state();
  }

  /** Serialized so that the timer and the UI never write the config at the same time. */
  apply({ onlyIfChanged = false } = {}): Promise<void> {
    const job = this.#queue.then(async () => {
      const { settings, plan } = this.state();
      const signature = JSON.stringify([plan, renderRoutingBlock(settings, plan), settings.leanContext !== false]);
      if (onlyIfChanged && signature === this.#applied) return;
      await applyPlan(this.claw, settings, plan, this.#paths);
      this.#applied = signature;
      this.lastAppliedAt = Date.now();
    });
    this.#queue = job.catch(() => {});
    return job;
  }

  async tick(): Promise<void> {
    this.history.record(await this.refreshUsage());
    const settings = this.settings();
    if (settings.managed && settings.autoFailover) await this.apply({ onlyIfChanged: true });
  }
}
