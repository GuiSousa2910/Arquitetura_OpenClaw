import { execFile } from "node:child_process";
import { dirname, delimiter, join } from "node:path";

/** Everything Maestro needs from OpenClaw. The CLI implementation reuses the CLI's own gateway credentials. */
export interface OpenClaw {
  call(method: string, params?: object): Promise<unknown>;
  addAgent(id: string, workspace: string): Promise<void>;
  patchConfig(patch: object): Promise<void>;
}

const nodeDir = dirname(process.execPath);
const bin = process.env.OPENCLAW_BIN ?? join(nodeDir, "openclaw");

export function errorDetail(output: string): string {
  const message = /"message":\s*("(?:[^"\\]|\\.)*")/.exec(output)?.[1];
  return message ? JSON.parse(message) : output.trim().split("\n").slice(-6).join("\n");
}

export function failureReason(
  error: { killed?: boolean; message: string },
  stdout: string,
  stderr: string,
  timeoutMs: number,
): string {
  if (error.killed) return `timed out after ${timeoutMs / 1000} s`;
  return errorDetail(stdout.includes('"message"') ? stdout : stderr || stdout || error.message);
}

function run(args: string[], input?: string, timeout = 60_000): Promise<string> {
  return new Promise((resolve, reject) => {
    const env = { ...process.env, PATH: `${nodeDir}${delimiter}${process.env.PATH ?? ""}` };
    const child = execFile(bin, args, { env, timeout, maxBuffer: 64 * 1024 * 1024 }, (error, stdout, stderr) => {
      if (!error) return resolve(stdout);
      reject(new Error(`openclaw ${args.slice(0, 3).join(" ")}: ${failureReason(error, stdout, stderr, timeout)}`));
    });
    child.stdin?.end(input ?? "");
  });
}

// Config writes validate every model route and take minutes on a cold WSL.
const SLOW_MS = 360_000;

export const openclawCli: OpenClaw = {
  async call(method, params = {}) {
    const out = await run(["gateway", "call", method, "--json", "--timeout", "30000", "--params", JSON.stringify(params)]);
    return JSON.parse(out.slice(out.indexOf("{")));
  },
  async addAgent(id, workspace) {
    await run(["agents", "add", id, "--workspace", workspace, "--non-interactive"], undefined, SLOW_MS);
  },
  async patchConfig(patch) {
    await run(["config", "patch", "--stdin"], JSON.stringify(patch), SLOW_MS);
  },
};
