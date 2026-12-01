import { useState } from "react";
import type { Settings } from "../../server/types.ts";
import { api, usePolling } from "./api.ts";
import type { Edit } from "./App.tsx";

export function Agents({ settings, edit }: { settings: Settings; edit: Edit }) {
  const { data, error } = usePolling<{ models: { ref: string; name: string }[] }>("/catalog", 300_000);
  const { data: levels } = usePolling<{ agents: Record<string, { current: string | null; levels: string[] }> }>(
    "/levels",
    60_000,
  );
  const [newId, setNewId] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const harnesses = settings.slots.flatMap((s) => s.acp.map((a) => `acp:${a}`));
  const options = [...(data?.models.map((m) => m.ref) ?? []), ...harnesses];

  const suggest = async () => {
    try {
      const { chains } = await api<{ chains: Record<string, string[]> }>("/suggest");
      setProblem(
        data?.models.length ? null : "O catálogo de modelos está vazio. Faça os logins e sugira novamente.",
      );
      edit((d) => d.agents.forEach((a) => chains[a.id]?.length && (a.chain = chains[a.id])));
    } catch (e) {
      setProblem((e as Error).message);
    }
  };

  const addAgent = () => {
    if (!/^[a-z][a-z0-9-]{0,30}$/.test(newId) || settings.agents.some((a) => a.id === newId)) {
      setProblem("Use um nome novo, com letras minúsculas, números e hífen.");
      return;
    }
    edit((d) => d.agents.push({ id: newId, description: "", chain: [] }));
    setNewId("");
    setProblem(null);
  };

  return (
    <>
      <section>
        <h2>
          Agentes <button onClick={suggest}>Sugerir cadeias</button>
        </h2>
        <p className="empty">A ordem da cadeia é a ordem de tentativa. O primeiro item é o principal.</p>
        {error && <p className="notice bad">{error}</p>}
        {problem && <p className="notice warn">{problem}</p>}
        <div className="cards">
          {settings.agents.map((agent, i) => (
            <article key={agent.id}>
              <h3>
                {agent.id}
                {agent.id !== "main" && (
                  <button
                    title="Tira o agente do Maestro. Ele continua existindo no OpenClaw."
                    onClick={() =>
                      edit((d) => {
                        d.agents.splice(i, 1);
                        d.routes = d.routes.filter((r) => r.agent !== agent.id);
                        if (d.planner === agent.id) delete d.planner;
                      })
                    }
                  >
                    Remover
                  </button>
                )}
              </h3>
              <textarea
                aria-label={`Função de ${agent.id}`}
                value={agent.description}
                maxLength={300}
                onChange={(e) => edit((d) => (d.agents[i].description = e.target.value.replace(/[\r\n]/g, " ")))}
              />
              <label>
                Effort{" "}
                <select
                  value={agent.effort ?? ""}
                  onChange={(e) =>
                    edit((d) => {
                      if (e.target.value) d.agents[i].effort = e.target.value;
                      else delete d.agents[i].effort;
                    })
                  }
                >
                  <option value="">padrão do modelo</option>
                  {[...new Set([...(levels?.agents[agent.id]?.levels ?? []), ...(agent.effort ? [agent.effort] : [])])].map(
                    (level) => (
                      <option key={level}>{level}</option>
                    ),
                  )}
                </select>{" "}
                <small>em uso: {levels?.agents[agent.id]?.current ?? "-"}</small>
              </label>
              {agent.chain[0]?.startsWith("acp:") && <small>O programa externo usa o effort dele; este vale para a reserva.</small>}
              {agent.chain[0]?.startsWith("copilot-fusion/") && (
                <small>No Fusion o nível é o nome do modelo (standard, high ou max). Somente leitura.</small>
              )}
              <label>
                <input
                  type="checkbox"
                  checked={agent.readOnly === true}
                  onChange={(e) =>
                    edit((d) => {
                      if (e.target.checked) d.agents[i].readOnly = true;
                      else delete d.agents[i].readOnly;
                    })
                  }
                />{" "}
                Somente leitura
              </label>
              <ol>
                {agent.chain.map((target, j) => (
                  <li key={target}>
                    <span>{target}</span>
                    <button
                      aria-label="Subir"
                      disabled={j === 0}
                      onClick={() =>
                        edit((d) => {
                          const c = d.agents[i].chain;
                          [c[j - 1], c[j]] = [c[j], c[j - 1]];
                        })
                      }
                    >
                      ↑
                    </button>
                    <button aria-label="Tirar" onClick={() => edit((d) => d.agents[i].chain.splice(j, 1))}>
                      ✕
                    </button>
                  </li>
                ))}
              </ol>
              <select
                aria-label={`Adicionar modelo a ${agent.id}`}
                value=""
                onChange={(e) => edit((d) => d.agents[i].chain.push(e.target.value))}
              >
                <option value="" disabled>
                  Adicionar modelo ou programa…
                </option>
                {options
                  .filter((o) => !agent.chain.includes(o))
                  .map((o) => (
                    <option key={o}>{o}</option>
                  ))}
              </select>
            </article>
          ))}
        </div>
        <p>
          <input placeholder="novo-agente" value={newId} onChange={(e) => setNewId(e.target.value)} />{" "}
          <button onClick={addAgent}>Criar agente</button>
        </p>
      </section>

      <section>
        <h2>Quem planeja</h2>
        <p>
          <select
            aria-label="Quem planeja"
            value={settings.planner ?? ""}
            onChange={(e) =>
              edit((d) => {
                if (e.target.value) d.planner = e.target.value;
                else delete d.planner;
              })
            }
          >
            <option value="">main (planeja sozinho)</option>
            {settings.agents
              .filter((a) => a.id !== "main")
              .map((a) => (
                <option key={a.id}>{a.id}</option>
              ))}
          </select>{" "}
          <small>O escolhido faz o plano; o main coordena a execução.</small>
        </p>
      </section>

      <section>
        <h2>Qual tarefa vai para quem</h2>
        {settings.routes.map((route, i) => (
          <p className="route" key={i}>
            <input
              aria-label="Tipo de tarefa"
              value={route.task}
              onChange={(e) => edit((d) => (d.routes[i].task = e.target.value))}
            />
            <select
              aria-label="Agente"
              value={route.agent}
              onChange={(e) => edit((d) => (d.routes[i].agent = e.target.value))}
            >
              {settings.agents.map((a) => (
                <option key={a.id}>{a.id}</option>
              ))}
            </select>
            <select
              aria-label="Effort desta tarefa"
              value={route.effort ?? ""}
              onChange={(e) =>
                edit((d) => {
                  if (e.target.value) d.routes[i].effort = e.target.value;
                  else delete d.routes[i].effort;
                })
              }
            >
              <option value="">effort do agente</option>
              {(settings.agents.find((a) => a.id === route.agent)?.chain[0]?.startsWith("copilot-fusion/")
                ? ["standard", "high", "max"]
                : ["low", "medium", "high", "xhigh", "max"]
              ).map((level) => (
                <option key={level}>{level}</option>
              ))}
            </select>
            <button aria-label="Tirar" onClick={() => edit((d) => d.routes.splice(i, 1))}>
              ✕
            </button>
          </p>
        ))}
        <button onClick={() => edit((d) => d.routes.push({ task: "Nova tarefa", agent: "main" }))}>Adicionar regra</button>
      </section>
    </>
  );
}
