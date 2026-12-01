// Bridges OpenClaw's text CLI backend to the Copilot CLI: prompt on stdin, final answer on stdout.
import { spawn } from "node:child_process";
import { homedir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { text } from "node:stream/consumers";
import { copilotArgs, parseRun, recordRun } from "./lib.js";

const tier = process.argv[process.argv.indexOf("--tier") + 1] ?? "high";
const directories = JSON.parse(process.env.FUSION_DIRS ?? "[]");
const prompt = await text(process.stdin);
// Linux refuses a single argument above 128 KiB
if (Buffer.byteLength(prompt) > 120_000) {
  console.error("pedido grande demais para o Fusion; envie caminhos de arquivos em vez do conteúdo");
  process.exit(2);
}

const child = spawn("copilot", copilotArgs(prompt, tier, directories), { stdio: ["ignore", "pipe", "pipe"] });
/** @type {string[]} */
const lines = [];
let errors = "";
child.stderr.on("data", (chunk) => (errors = (errors + chunk).slice(-4000)));
createInterface({ input: child.stdout }).on("line", (line) => {
  lines.push(line);
  process.stderr.write("."); // progress, so OpenClaw's silence watchdog does not stop a long run
});
for (const signal of /** @type {const} */ (["SIGINT", "SIGTERM"])) process.on(signal, () => child.kill(signal));

child.on("error", (error) => {
  console.error(error.message);
  process.exit(1);
});
child.on("close", (code) => {
  const run = parseRun(lines);
  const state = process.env.MAESTRO_STATE_DIR ?? join(homedir(), ".openclaw-maestro");
  if (run.credits > 0) {
    recordRun(join(state, "fusion-usage.jsonl"), { ts: Date.now(), tier, model: run.model, credits: run.credits });
  }
  if (code !== 0 || run.exitCode !== 0 || !run.text) {
    console.error(`\ncopilot falhou (código ${code}): ${errors.trim()}`);
    process.exit(1);
  }
  process.stdout.write(run.text);
});
