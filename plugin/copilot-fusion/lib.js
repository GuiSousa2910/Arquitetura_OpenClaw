import { appendFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";

const TIERS = ["standard", "high", "max"];

/** Arguments for one read-only Copilot CLI run. Deny rules win over any allow rule saved on the machine. */
/**
 * @param {string} prompt
 * @param {string} tier
 * @param {string[]} directories
 */
export function copilotArgs(prompt, tier, directories) {
  if (!TIERS.includes(tier)) throw new Error(`unknown Fusion tier: ${tier}`);
  return [
    "--prompt",
    prompt,
    "--model",
    "fusion",
    "--fusion-tier",
    tier,
    "--output-format",
    "json",
    "--no-ask-user",
    "--disable-builtin-mcps",
    "--deny-tool=write",
    "--deny-tool=shell",
    ...directories.flatMap((d) => ["--add-dir", d]),
  ];
}

/** @param {string[]} lines */
export function parseRun(lines) {
  const run = { text: "", model: "", reason: "", credits: 0, exitCode: 1 };
  for (const line of lines) {
    let event;
    try {
      event = JSON.parse(line);
    } catch {
      continue;
    }
    const data = event.data ?? {};
    if (event.type === "session.auto_mode_resolved") {
      run.model = data.chosenModel ?? "";
      run.reason = data.selectionReason ?? "";
    } else if (event.type === "assistant.message") {
      if (data.content) run.text = data.content;
      if (!run.model) run.model = data.model ?? "";
    } else if (event.type === "session.usage_checkpoint") {
      // cumulative for the session, in billionths of an AI credit
      run.credits = Math.max(run.credits, (data.totalNanoAiu ?? 0) / 1e9);
    } else if (event.type === "result") {
      run.exitCode = event.exitCode ?? 1;
    }
  }
  return run;
}

/**
 * @param {string} path
 * @param {{ ts: number, tier: string, model: string, credits: number }} record
 */
export function recordRun(path, record) {
  mkdirSync(dirname(path), { recursive: true });
  appendFileSync(path, `${JSON.stringify(record)}\n`, { mode: 0o600 });
}
