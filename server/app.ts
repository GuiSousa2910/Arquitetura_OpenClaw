import { existsSync } from "node:fs";
import fastifyStatic from "@fastify/static";
import Fastify from "fastify";
import { FUSION_MODELS } from "./fusion.ts";
import type { Maestro } from "./maestro.ts";
import { suggestChains } from "./router.ts";
import { ValidationError } from "./settings.ts";
import { copilotEstimate, modelUsageRows } from "./usage.ts";

type Json = Record<string, any>;

export function buildApp(maestro: Maestro, options: { port: number; webDir?: string }) {
  const app = Fastify();
  const hosts = new Set([`127.0.0.1:${options.port}`, `localhost:${options.port}`]);

  // Loopback only is not enough: another website open in the browser must not reach this API.
  app.addHook("onRequest", async (request, reply) => {
    const origin = request.headers.origin;
    const foreignOrigin = origin !== undefined && !hosts.has(origin.replace(/^http:\/\//, ""));
    if (!hosts.has(request.headers.host ?? "") || (request.method !== "GET" && foreignOrigin)) {
      return reply.code(403).send({ error: "forbidden" });
    }
  });

  app.setErrorHandler((error: Error & { statusCode?: number }, _request, reply) => {
    const status = error instanceof ValidationError ? 400 : (error.statusCode ?? 502);
    reply.code(status).send({ error: error.message });
  });

  const catalog = async () => {
    const raw = (await maestro.claw.call("models.list")) as Json;
    // "acp-*" entries belong to external programs and cannot be an agent's model
    const usable = ((raw.models ?? []) as Json[]).filter((m) => !String(m.provider).startsWith("acp-"));
    const listed = usable.map((m) => ({
      ref: String(m.id).startsWith(`${m.provider}/`) ? String(m.id) : `${m.provider}/${m.id}`,
      name: String(m.name ?? m.id),
    }));
    const known = new Set(listed.map((m) => m.ref));
    return maestro.fusionEnabled() ? [...listed, ...FUSION_MODELS.filter((m) => !known.has(m.ref))] : listed;
  };

  app.get("/api/state", async () => maestro.state());
  app.put("/api/settings", async (request) => maestro.save(request.body));
  app.post("/api/apply", async () => {
    await maestro.refreshUsage();
    await maestro.apply();
    return maestro.state();
  });
  app.get("/api/catalog", async () => ({ models: await catalog() }));
  app.get("/api/suggest", async () => ({ chains: suggestChains((await catalog()).map((m) => m.ref)) }));

  app.get("/api/levels", async () => {
    const raw = (await maestro.claw.call("agents.list")) as Json;
    return {
      agents: Object.fromEntries(
        ((raw.agents ?? []) as Json[]).map((a) => [
          a.id,
          { current: a.thinkingDefault ?? null, levels: ((a.thinkingLevels ?? []) as Json[]).map((l) => l.id) },
        ]),
      ),
    };
  });

  app.get("/api/sessions", async () => {
    const raw = (await maestro.claw.call("sessions.list", { limit: 100 })) as Json;
    return {
      sessions: ((raw.sessions ?? []) as Json[]).map((s) => ({
        key: s.key,
        agentId: /^agent:([^:]+):/.exec(s.key)?.[1] ?? "?",
        kind: String(s.key).split(":")[2] ?? "",
        // The gateway fills the default model on external (ACP) sessions, which run their own.
        model:
          s.agentRuntime?.id === "acpx" ? "programa externo (ACP)" : [s.modelProvider, s.model].filter(Boolean).join("/"),
        tokens: s.totalTokens ?? null,
        active: Boolean(s.hasActiveRun || s.hasActiveSubagentRun),
        updatedAt: s.updatedAt ?? null,
      })),
    };
  });

  app.get("/api/usage", async () => {
    const today = new Date().toISOString().slice(0, 10);
    const raw = (await maestro.claw.call("sessions.usage", {
      startDate: `${today.slice(0, 8)}01`,
      endDate: today,
      agentScope: "all",
      limit: 1000,
    })) as Json;
    const models = modelUsageRows(raw);
    const { copilot } = maestro.settings();
    const estimate = copilotEstimate(models, copilot.prices);
    const fusion = maestro.fusionUsage(Date.parse(`${today.slice(0, 8)}01`));
    return {
      providers: await maestro.refreshUsage(),
      models,
      daily: raw.aggregates?.daily ?? [],
      copilot: { ...estimate, credits: estimate.credits + fusion.credits, monthlyCredits: copilot.monthlyCredits },
      fusion,
      history: maestro.history.since(Date.now() - 24 * 3600 * 1000),
    };
  });

  if (options.webDir && existsSync(options.webDir)) app.register(fastifyStatic, { root: options.webDir });
  return app;
}
