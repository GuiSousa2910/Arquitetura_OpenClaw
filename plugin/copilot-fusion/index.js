import { homedir } from "node:os";
import { join } from "node:path";
import { definePluginEntry } from "openclaw/plugin-sdk/plugin-entry";

// plain JavaScript: OpenClaw runs a copy under node_modules, where Node does not strip TypeScript types
const runner = join(import.meta.dirname, "runner.js");

export default definePluginEntry({
  id: "copilot-fusion",
  name: "Copilot Fusion",
  description: "Run GitHub Copilot Fusion through the Copilot CLI, read-only",
  register(api) {
    const directories = api.pluginConfig?.directories ?? [join(homedir(), "projects")];
    api.registerCliBackend({
      id: "copilot-fusion",
      modelProvider: "copilot-fusion",
      // the Copilot CLI always has its own tools; the runner denies writing and shell
      nativeToolMode: "always-on",
      config: {
        command: process.execPath,
        args: [runner],
        output: "text",
        input: "stdin",
        modelArg: "--tier",
        env: { FUSION_DIRS: JSON.stringify(directories) },
        sessionMode: "none",
        serialize: true,
      },
    });
  },
});
