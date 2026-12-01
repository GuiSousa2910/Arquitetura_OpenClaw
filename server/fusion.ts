import { existsSync, readFileSync } from "node:fs";

export const FUSION_PLUGIN = "copilot-fusion";
export const FUSION_MODELS = ["standard", "high", "max"].map((tier) => ({
  ref: `${FUSION_PLUGIN}/${tier}`,
  name: `Copilot Fusion ${tier}`,
}));

/** Fusion runs bypass OpenClaw's token accounting, so the plugin keeps its own log. */
export function fusionUsage(path: string, since: number) {
  const total = { runs: 0, credits: 0, models: {} as Record<string, number> };
  if (!existsSync(path)) return total;
  for (const line of readFileSync(path, "utf8").split("\n")) {
    try {
      const run = JSON.parse(line);
      if (!(run.ts >= since)) continue;
      total.runs += 1;
      total.credits = Math.round((total.credits + run.credits) * 10_000) / 10_000;
      total.models[run.model] = (total.models[run.model] ?? 0) + 1;
    } catch {
      continue;
    }
  }
  return total;
}
