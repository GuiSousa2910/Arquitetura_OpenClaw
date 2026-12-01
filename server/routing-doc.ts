import type { AgentPlan, Settings } from "./types.ts";

const START = "<!-- maestro:start -->";
const END = "<!-- maestro:end -->";

const FUSION_TIERS = ["standard", "high", "max"];
const THINKING = ["off", "minimal", "low", "medium", "high", "xhigh", "adaptive", "max", "ultra"];

function spawn(agent: AgentPlan, effort?: string): string {
  const fusion = agent.models[0]?.startsWith("copilot-fusion/");
  let extra = "";
  if (effort && fusion && FUSION_TIERS.includes(effort)) extra = `, model: "copilot-fusion/${effort}"`;
  else if (effort && THINKING.includes(effort)) extra = `, thinking: "${effort}"`;
  return `sessions_spawn({ agentId: "${agent.id}"${extra} })`;
}

function delegation(agent: AgentPlan, effort?: string): string {
  const [first] = agent.chain;
  if (!first) return "nenhuma assinatura disponível; avise o usuário";
  if (!first.startsWith("acp:")) return spawn(agent, effort);
  const thinking = effort && THINKING.includes(effort) ? `, thinking: "${effort}"` : "";
  const harness = `sessions_spawn({ runtime: "acp", agentId: "${first.slice(4)}"${thinking} })`;
  return agent.models.length > 0 ? `${harness}; se falhar, ${spawn(agent, effort)}` : harness;
}

export const GIT_SAFETY = "Antes de editar um repositório, rode git status. Não faça commit, push nem apague arquivos sem pedido explícito.";

function projectLines(settings: Settings): string[] {
  if (!settings.projects?.length) return [];
  return [
    "",
    "## Projetos",
    "",
    ...settings.projects.map((p) => `- ${p.name}: ${p.path}`),
    "",
    "- Em todo sessions_spawn sobre um projeto, passe cwd com a pasta dele e caminhos absolutos.",
    "- Tarefa em dois ou mais projetos: um subagente por projeto, em paralelo, e depois junte os resultados.",
    `- ${GIT_SAFETY}`,
  ];
}

export function renderRoutingBlock(settings: Settings, plan: AgentPlan[]): string {
  const rows = settings.routes.flatMap((route) => {
    const agent = plan.find((a) => a.id === route.agent);
    const note = agent?.readOnly ? " (somente leitura: não peça para gravar arquivos)" : "";
    return agent ? [`- ${route.task}: ${delegation(agent, route.effort)}${note}`] : [];
  });
  const planner = plan.find((a) => a.id === settings.planner && a.id !== "main");
  const planning = planner
    ? `2. Em tarefa não trivial, peça primeiro o plano: ${delegation(planner)}. Envie o objetivo, os caminhos absolutos e o contexto necessário, pois ele pode não lembrar de pedidos anteriores. Delegue a execução seguindo o plano.`
    : "2. Planeje uma vez. Cada subtarefa leva só o objetivo, os arquivos citados e o critério de pronto.";
  return [
    "## Roteamento (gerado pelo Maestro; não edite este bloco)",
    "",
    "Você coordena e delega. Não implemente o que um especialista pode fazer.",
    `Assinaturas ligadas: ${settings.slots.filter((s) => s.enabled).map((s) => s.label).join(", ")}.`,
    "Não dependa de uma assinatura marcada como temporária.",
    "",
    "1. Escolha a linha mais barata que resolve a tarefa.",
    planning,
    "3. Rode em paralelo as subtarefas que não tocam nos mesmos arquivos.",
    "4. A revisão usa uma família de modelo diferente da de quem escreveu o código.",
    "5. Peça relatórios curtos: o que mudou, como foi verificado e o que falta.",
    "",
    ...rows,
    ...projectLines(settings),
  ].join("\n");
}

export function renderRoleBlock(agent: AgentPlan): string {
  return [
    `## Função: ${agent.id} (gerado pelo Maestro; não edite este bloco)`,
    "",
    agent.description,
    "",
    "- Leia somente o necessário para a subtarefa recebida.",
    `- ${GIT_SAFETY}`,
    ...(agent.readOnly ? ["- Você é somente leitura: não grave nem altere arquivos, nem por comandos."] : []),
    "- Termine com um relatório curto: o que mudou, como foi verificado e o que falta.",
  ].join("\n");
}

export function upsertManagedBlock(content: string, block: string): string {
  const managed = `${START}\n${block}\n${END}`;
  const from = content.indexOf(START);
  const to = content.indexOf(END);
  if (from !== -1 && to > from) return content.slice(0, from) + managed + content.slice(to + END.length);
  const prefix = content.trim() === "" ? "" : `${content.trimEnd()}\n\n`;
  return `${prefix}${managed}\n`;
}
