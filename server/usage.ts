import type { Price, ProviderUsage } from "./types.ts";

type Json = Record<string, any>;

export function parseProviders(raw: unknown): ProviderUsage[] {
  const providers: Json[] = (raw as Json | null)?.providers ?? [];
  return providers.map((p) => ({
    provider: p.provider,
    displayName: p.displayName ?? p.provider,
    windows: p.windows ?? [],
    plan: p.plan,
    error: p.error,
  }));
}

export interface ModelUsage {
  provider: string;
  model: string;
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
  total: number;
  /** USD calculated by OpenClaw from list prices; missingCost counts entries it could not price. */
  costUsd: number;
  missingCost: number;
}

export function modelUsageRows(raw: unknown): ModelUsage[] {
  const rows: Json[] = (raw as Json | null)?.aggregates?.byModel ?? [];
  return rows.map((r) => ({
    provider: r.provider ?? "?",
    model: r.model ?? "?",
    input: r.totals?.input ?? 0,
    output: r.totals?.output ?? 0,
    cacheRead: r.totals?.cacheRead ?? 0,
    cacheWrite: r.totals?.cacheWrite ?? 0,
    total: r.totals?.totalTokens ?? 0,
    costUsd: r.totals?.totalCost ?? 0,
    missingCost: r.totals?.missingCostEntries ?? 0,
  }));
}

const USD_PER_CREDIT = 0.01;

/**
 * Local estimate of GitHub AI Credits. A configured price wins over the cost OpenClaw calculated.
 * Models with no usable cost are listed, not counted as free.
 */
export function copilotEstimate(rows: ModelUsage[], prices: Record<string, Price>) {
  let usd = 0;
  const unpriced: string[] = [];
  for (const row of rows) {
    if (row.provider !== "github-copilot" || row.total === 0) continue;
    const price = prices[row.model];
    if (price) {
      const written = (row.input + row.cacheWrite) * price.input;
      usd += (written + row.output * price.output + row.cacheRead * price.cacheRead) / 1_000_000;
      continue;
    }
    usd += row.costUsd;
    if (row.costUsd === 0 || row.missingCost > 0) unpriced.push(row.model);
  }
  return { credits: Math.round((usd / USD_PER_CREDIT) * 100) / 100, unpriced };
}

/** A provider that failed to answer keeps its last windows until they reset: no news is not fresh quota. */
export function keepKnownWindows(next: ProviderUsage[], previous: ProviderUsage[], now = Date.now()): ProviderUsage[] {
  return next.map((provider) => {
    if (!provider.error || provider.windows.length > 0) return provider;
    const known = previous.find((p) => p.provider === provider.provider)?.windows ?? [];
    return { ...provider, windows: known.filter((w) => w.resetAt === undefined || w.resetAt > now) };
  });
}
