import { useState } from "react";
import type { Settings } from "../../server/types.ts";
import { api, type State, time, usePolling } from "./api.ts";
import { Agents } from "./Agents.tsx";
import { Live } from "./Live.tsx";
import { Projects } from "./Projects.tsx";
import { Slots } from "./Slots.tsx";
import { Usage } from "./Usage.tsx";

const TABS = ["Ao vivo", "Consumo", "Agentes e roteamento", "Projetos", "Assinaturas"] as const;

export type Edit = (change: (draft: Settings) => void) => void;

export function App() {
  const [tab, setTab] = useState<(typeof TABS)[number]>("Ao vivo");
  const { data: state, error, reload } = usePolling<State>("/state", 15_000);
  const [draft, setDraft] = useState<Settings | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const settings = draft ?? state?.settings;
  const edit: Edit = (change) => {
    if (!settings) return;
    const next = structuredClone(settings);
    change(next);
    setDraft(next);
  };

  const save = async () => {
    setBusy(true);
    setMessage(null);
    try {
      await api("/settings", { method: "PUT", body: settings });
      setDraft(null);
      setMessage("Configuração aplicada no OpenClaw.");
      reload();
    } catch (e) {
      setMessage(`Não foi aplicado: ${(e as Error).message}`);
    } finally {
      setBusy(false);
    }
  };

  const ready = !!settings?.agents.find((a) => a.id === "main")?.chain.some((t) => !t.startsWith("acp:"));
  const editing = tab === "Agentes e roteamento" || tab === "Projetos" || tab === "Assinaturas";

  return (
    <main>
      <header>
        <h1>Maestro</h1>
        <nav>
          {TABS.map((name) => (
            <button key={name} aria-current={tab === name ? "page" : undefined} onClick={() => setTab(name)}>
              {name}
            </button>
          ))}
        </nav>
        <a href="http://127.0.0.1:18789/" target="_blank" rel="noreferrer">
          Abrir chat do OpenClaw
        </a>
      </header>

      {error && <p className="notice bad">Painel sem resposta: {error}</p>}
      {state?.lastError && <p className="notice bad">OpenClaw: {state.lastError}</p>}
      {state && !state.settings.managed && (
        <p className="notice">
          Nada foi gravado no OpenClaw ainda. Depois dos logins, abra Agentes e roteamento, clique em Sugerir cadeias,
          revise e salve.
        </p>
      )}
      {!!state?.exhausted.length && (
        <p className="notice warn">⚠ Acima do limite de cota: {state.exhausted.join(", ")}. Movido para o fim das cadeias.</p>
      )}

      {tab === "Ao vivo" && <Live />}
      {tab === "Consumo" && <Usage threshold={settings?.threshold ?? 85} />}
      {tab === "Agentes e roteamento" && settings && <Agents settings={settings} edit={edit} />}
      {tab === "Projetos" && settings && <Projects settings={settings} edit={edit} />}
      {tab === "Assinaturas" && settings && <Slots settings={settings} edit={edit} />}

      {editing && settings && (
        <footer>
          <button className="primary" disabled={busy || !ready || (!draft && settings.managed)} onClick={save}>
            {busy ? "Aplicando…" : "Salvar e aplicar"}
          </button>
          {draft && (
            <button disabled={busy} onClick={() => setDraft(null)}>
              Descartar
            </button>
          )}
          <span>
            {ready ? (message ?? `Última aplicação: ${time(state?.lastAppliedAt)}`) : "O agente main precisa de um modelo para salvar."}
          </span>
        </footer>
      )}
    </main>
  );
}
