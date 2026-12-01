import { useCallback, useEffect, useState } from "react";
import type { AgentPlan, ProviderUsage, Settings } from "../../server/types.ts";

export interface State {
  settings: Settings;
  plan: AgentPlan[];
  exhausted: string[];
  providers: ProviderUsage[];
  lastAppliedAt: number | null;
  lastError: string | null;
}

export interface Session {
  key: string;
  agentId: string;
  kind: string;
  model: string;
  tokens: number | null;
  active: boolean;
  updatedAt: number | null;
}

export interface Usage {
  providers: ProviderUsage[];
  models: { provider: string; model: string; input: number; output: number; cacheRead: number; cacheWrite: number; total: number }[];
  daily: { date: string; tokens?: number; totalTokens?: number }[];
  copilot: { credits: number; unpriced: string[]; monthlyCredits: number };
  fusion: { runs: number; credits: number; models: Record<string, number> };
}

export async function api<T>(path: string, init?: { method: string; body?: unknown }): Promise<T> {
  const response = await fetch(`/api${path}`, {
    method: init?.method ?? "GET",
    headers: init?.body ? { "content-type": "application/json" } : undefined,
    body: init?.body ? JSON.stringify(init.body) : undefined,
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error ?? response.statusText);
  return data as T;
}

/** Fetches now and again `everyMs` after each answer, so slow answers never pile up. Pauses in hidden tabs. */
export function usePolling<T>(path: string, everyMs: number) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [round, setRound] = useState(0);
  const reload = useCallback(() => setRound((n) => n + 1), []);
  useEffect(() => {
    let stopped = false;
    let timer: number | undefined;
    const load = async () => {
      if (!document.hidden) {
        try {
          const next = await api<T>(path);
          if (!stopped) {
            setData(next);
            setError(null);
          }
        } catch (e) {
          if (!stopped) setError((e as Error).message);
        }
      }
      if (!stopped) timer = window.setTimeout(load, everyMs);
    };
    void load();
    return () => {
      stopped = true;
      window.clearTimeout(timer);
    };
  }, [path, everyMs, round]);
  return { data, error, reload };
}

export const number = (n: number) => n.toLocaleString("pt-BR", { maximumFractionDigits: 1 });
export const time = (ts: number | null | undefined) => (ts ? new Date(ts).toLocaleString("pt-BR") : "-");
