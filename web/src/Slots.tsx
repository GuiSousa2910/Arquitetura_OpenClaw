import { useState } from "react";
import type { Price, Settings } from "../../server/types.ts";
import type { Edit } from "./App.tsx";

const PRICE_FIELDS: [keyof Price, string][] = [
  ["input", "Entrada"],
  ["output", "Saída"],
  ["cacheRead", "Cache"],
];

export function Slots({ settings, edit }: { settings: Settings; edit: Edit }) {
  const [model, setModel] = useState("");
  return (
    <>
      <section>
        <h2>Assinaturas</h2>
        <p className="empty">Desligar uma assinatura a retira de todas as cadeias. As cadeias salvas são mantidas.</p>
        <div className="cards">
          {settings.slots.map((slot, i) => (
            <article key={slot.id}>
              <h3>{slot.label}</h3>
              <label>
                <input
                  type="checkbox"
                  checked={slot.enabled}
                  onChange={(e) => edit((d) => (d.slots[i].enabled = e.target.checked))}
                />{" "}
                {slot.enabled ? "Ligada" : "Desligada"}
              </label>
              <small>
                Provedores: {slot.providers.join(", ")} · Programas: {slot.acp.join(", ")}
              </small>
            </article>
          ))}
        </div>
      </section>
      <section>
        <h2>Troca automática por cota</h2>
        <p>
          <label>
            <input type="checkbox" checked={settings.autoFailover} onChange={(e) => edit((d) => (d.autoFailover = e.target.checked))} />{" "}
            Mover para o fim da cadeia a assinatura que passar do limite
          </label>
        </p>
        <p>
          <label>
            Limite (%){" "}
            <input type="number" min={1} max={100} value={settings.threshold} onChange={(e) => edit((d) => (d.threshold = Number(e.target.value)))} />
          </label>
        </p>
      </section>
      <section>
        <h2>Economia de contexto</h2>
        <p>
          <label>
            <input type="checkbox" checked={settings.leanContext !== false} onChange={(e) => edit((d) => (d.leanContext = e.target.checked))} />{" "}
            Enviar a cada agente só as ferramentas do seu papel
          </label>
        </p>
        <p className="empty">
          Sem skills. Os especialistas ficam com arquivos, comandos e web; o main fica também com delegação e memória.
          Desligue para devolver navegador, automações e as demais ferramentas.
        </p>
      </section>
      <section>
        <h2>Copilot AI Credits</h2>
        <p>
          <label>
            Créditos por mês{" "}
            <input type="number" min={0} value={settings.copilot.monthlyCredits} onChange={(e) => edit((d) => (d.copilot.monthlyCredits = Number(e.target.value)))} />
          </label>
        </p>
        <p className="empty">
          O OpenClaw já calcula o custo por modelo. Cadastre um preço (US$ por 1 milhão de tokens) só para
          substituir esse cálculo. 1 crédito = US$ 0,01.
        </p>
        {Object.entries(settings.copilot.prices).map(([id, price]) => (
          <p className="route" key={id}>
            <strong>{id}</strong>
            {PRICE_FIELDS.map(([field, label]) => (
              <label key={field}>
                {label}{" "}
                <input type="number" min={0} step="0.01" value={price[field]} onChange={(e) => edit((d) => (d.copilot.prices[id][field] = Number(e.target.value)))} />
              </label>
            ))}
            <button aria-label="Tirar" onClick={() => edit((d) => delete d.copilot.prices[id])}>
              ✕
            </button>
          </p>
        ))}
        <input placeholder="id do modelo (sem github-copilot/)" value={model} onChange={(e) => setModel(e.target.value)} />{" "}
        <button
          disabled={!model.trim()}
          onClick={() => {
            edit((d) => (d.copilot.prices[model.trim()] ??= { input: 0, output: 0, cacheRead: 0 }));
            setModel("");
          }}
        >
          Adicionar preço
        </button>
      </section>
    </>
  );
}
