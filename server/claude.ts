import { execFile } from "node:child_process";
import { tmpdir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import type { ProviderUsage } from "./types.ts";

const base = { provider: "anthropic", displayName: "Claude" };

export function parseClaudeUsage(text: string): ProviderUsage {
  const windows = [...text.matchAll(/^Current (session|week)([^:]*): (\d+(?:\.\d+)?)% used(?: · resets (.+))?$/gm)].map(
    ([, kind, detail, percent, reset]) => ({
      label: `${kind === "session" ? "da sessão" : "da semana"}${detail}`,
      usedPercent: Number(percent),
      resetText: reset?.trim(),
    }),
  );
  return windows.length > 0 ? { ...base, windows } : { ...base, windows, error: "saída do /usage não reconhecida" };
}

const CACHE_MS = 5 * 60_000;

/** Asks the official program for its own quota, so no credential leaves it. Cached: each call starts a process. */
export function claudeUsageReader(): () => Promise<ProviderUsage> {
  const bin = dirname(process.execPath);
  let cached: { at: number; usage: ProviderUsage } | undefined;
  return async () => {
    if (cached && Date.now() - cached.at < CACHE_MS) return cached.usage;
    const usage = await new Promise<ProviderUsage>((resolve) => {
      const env = { ...process.env, PATH: `${bin}${delimiter}${process.env.PATH ?? ""}` };
      const child = execFile(
        join(bin, "claude"),
        ["-p", "/usage"],
        { env, cwd: tmpdir(), timeout: 60_000 },
        (error, stdout) => resolve(error ? { ...base, windows: [], error: "claude /usage falhou" } : parseClaudeUsage(stdout)),
      );
      child.stdin?.end();
    });
    cached = { at: Date.now(), usage };
    return usage;
  };
}
