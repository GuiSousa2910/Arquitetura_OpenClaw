import { homedir } from "node:os";
import { join } from "node:path";
import { buildApp } from "./app.ts";
import { claudeUsageReader } from "./claude.ts";
import { Maestro } from "./maestro.ts";
import { openclawCli } from "./openclaw.ts";

const port = Number(process.env.MAESTRO_PORT ?? 5180);
const maestro = new Maestro(openclawCli, {
  configPath: process.env.OPENCLAW_CONFIG_PATH ?? join(homedir(), ".openclaw", "openclaw.json"),
  stateDir: process.env.MAESTRO_STATE_DIR ?? join(homedir(), ".openclaw-maestro"),
}, { claudeUsage: claudeUsageReader() });

const app = buildApp(maestro, { port, webDir: join(import.meta.dirname, "..", "dist") });
await app.listen({ host: "127.0.0.1", port });
console.log(`Maestro: http://127.0.0.1:${port}`);

async function loop() {
  try {
    await maestro.tick();
  } catch (error) {
    maestro.lastError = (error as Error).message;
    console.error(maestro.lastError);
  }
  setTimeout(loop, 60_000);
}
void loop();
