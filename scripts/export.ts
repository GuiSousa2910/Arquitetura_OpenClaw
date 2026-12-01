// Writes a publishable snapshot of the whole setup: source code, documents and a redacted OpenClaw configuration.
// Usage: node scripts/export.ts <destination> [plan.md]
// Private names come from the machine and from ~/.openclaw-maestro/export-private.json, never from this repository.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir, userInfo } from "node:os";
import { dirname, join } from "node:path";
import JSON5 from "json5";
import { redactConfig, sanitize } from "../server/redact.ts";
import { loadSettings } from "../server/settings.ts";

const [destination, plan] = process.argv.slice(2);
if (!destination) throw new Error("uso: node scripts/export.ts <pasta de destino> [plano.md]");

const repo = join(import.meta.dirname, "..");
const state = join(homedir(), ".openclaw-maestro");
const settings = loadSettings(join(state, "maestro.json"));
const extraFile = join(state, "export-private.json");

const replacements: Record<string, string> = { [userInfo().username]: "usuario" };
for (const [index, project] of (settings.projects ?? []).entries()) {
  replacements[project.name] = `projeto-${String.fromCharCode(97 + index)}`;
  const windowsUser = /\/Users\/([^/]+)/.exec(project.path)?.[1];
  if (windowsUser) replacements[windowsUser] = "usuario-windows";
}
if (existsSync(extraFile)) Object.assign(replacements, JSON.parse(readFileSync(extraFile, "utf8")));

const clean = (text: string) => sanitize(text, replacements);
let count = 0;
function write(relative: string, content: string) {
  const target = join(destination, relative);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, content);
  count += 1;
}

const tracked = execFileSync("git", ["ls-files", "-z"], { cwd: repo, encoding: "utf8" }).split("\0").filter(Boolean);
for (const file of tracked) {
  const text = readFileSync(join(repo, file), "utf8");
  // the lock file only holds package names and hashes
  write(file, file === "package-lock.json" ? text : clean(text));
}

const config = JSON5.parse(readFileSync(join(homedir(), ".openclaw", "openclaw.json"), "utf8"));
write("openclaw/openclaw.redacted.json", `${clean(JSON.stringify(redactConfig(config), null, 2))}\n`);
write("openclaw/maestro.settings.json", `${clean(JSON.stringify(settings, null, 2))}\n`);
for (const [id, agent] of Object.entries<{ workspace?: string }>(config.agents?.entries ?? {})) {
  const file = agent.workspace && join(agent.workspace, "AGENTS.md");
  if (file && existsSync(file)) write(`openclaw/agents/${id}/AGENTS.md`, clean(readFileSync(file, "utf8")));
}
const units = join(homedir(), ".config", "systemd", "user");
for (const unit of readdirSync(units).filter((f) => /^openclaw-.*\.service$/.test(f))) {
  // service files may carry environment secrets: those lines are left out
  const text = readFileSync(join(units, unit), "utf8").replace(/^Environment=.*(TOKEN|KEY|SECRET|PASSWORD).*$/gim, "");
  write(`openclaw/systemd/${unit}`, clean(text));
}
if (plan) write("docs/PLANO-ORIGINAL.md", clean(readFileSync(plan, "utf8")));

console.log(`${count} arquivos em ${destination}; ${Object.keys(replacements).length} nomes privados substituídos`);
