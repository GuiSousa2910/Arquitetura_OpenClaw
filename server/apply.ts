import { copyFileSync, chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import JSON5 from "json5";
import type { OpenClaw } from "./openclaw.ts";
import { buildConfigPatch } from "./router.ts";
import { renderRoleBlock, renderRoutingBlock, upsertManagedBlock } from "./routing-doc.ts";
import type { AgentPlan, Settings } from "./types.ts";

export interface Paths {
  configPath: string;
  stateDir: string;
}

const KEEP_BACKUPS = 50;
const TEMPLATES = ["BOOTSTRAP.md", "SOUL.md", "IDENTITY.md", "USER.md"];

function backup({ configPath, stateDir }: Paths): void {
  const dir = join(stateDir, "backups");
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const target = join(dir, `openclaw-${new Date().toISOString().replaceAll(":", "-")}.json`);
  copyFileSync(configPath, target);
  chmodSync(target, 0o600); // the config holds the gateway token
  for (const old of readdirSync(dir).sort().slice(0, -KEEP_BACKUPS)) unlinkSync(join(dir, old));
}

const expand = (path: string) => path.replace(/^~(?=\/|$)/, homedir());

/** Writes the plan into OpenClaw: backup, missing agents, one validated config patch, then agent instructions. */
export async function applyPlan(claw: OpenClaw, settings: Settings, plan: AgentPlan[], paths: Paths): Promise<void> {
  const config = () => JSON5.parse(readFileSync(paths.configPath, "utf8")) ?? {};
  const read = () => config().agents?.entries ?? {};
  const before = read();
  const lean = settings.leanContext !== false;
  backup(paths);
  const defaultWorkspace = (id: string) => join(paths.stateDir, "workspaces", id);
  for (const agent of plan) {
    if (agent.id === "main" || before[agent.id]) continue;
    await claw.addAgent(agent.id, defaultWorkspace(agent.id));
    // Specialists only run delegated subtasks: the first-run ritual and generic template would waste tokens.
    for (const file of ["BOOTSTRAP.md", ...(lean ? ["AGENTS.md"] : [])]) {
      rmSync(join(defaultWorkspace(agent.id), file), { force: true });
    }
  }
  const patch: Record<string, unknown> = buildConfigPatch(plan, lean);
  const folders = settings.projects?.map((p) => p.path) ?? [];
  if (folders.length > 0 && config().plugins?.entries?.["copilot-fusion"]?.enabled) {
    const directories = [join(homedir(), "projects"), ...folders];
    patch.plugins = { entries: { "copilot-fusion": { config: { directories } } } };
  }
  await claw.patchConfig(patch);
  const entries = read();
  for (const agent of plan) {
    const workspace = expand(entries[agent.id]?.workspace ?? defaultWorkspace(agent.id));
    mkdirSync(workspace, { recursive: true });
    if (lean && agent.id !== "main" && workspace === defaultWorkspace(agent.id)) {
      for (const template of TEMPLATES) rmSync(join(workspace, template), { force: true });
    }
    const file = join(workspace, "AGENTS.md");
    const current = existsSync(file) ? readFileSync(file, "utf8") : "";
    const block = agent.id === "main" ? renderRoutingBlock(settings, plan) : renderRoleBlock(agent);
    writeFileSync(file, upsertManagedBlock(current, block));
  }
}
