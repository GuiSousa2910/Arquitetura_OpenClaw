import { number, type Session, time, usePolling } from "./api.ts";

export function Live() {
  const { data, error } = usePolling<{ sessions: Session[] }>("/sessions", 5_000);
  if (error) return <p className="notice bad">{error}</p>;
  if (!data) return <p>Carregando…</p>;
  const sessions = [...data.sessions].sort(
    (a, b) => Number(b.active) - Number(a.active) || (b.updatedAt ?? 0) - (a.updatedAt ?? 0),
  );
  return (
    <section>
      <h2>
        Sessões <small>{sessions.filter((s) => s.active).length} em execução</small>
      </h2>
      {sessions.length === 0 ? (
        <p className="empty">Nenhuma sessão ainda. Envie um pedido ao agente main no chat do OpenClaw.</p>
      ) : (
        <div className="scroll">
          <table>
            <thead>
              <tr>
                <th>Estado</th>
                <th>Agente</th>
                <th>Tipo</th>
                <th>Modelo</th>
                <th className="num">Tokens</th>
                <th>Atualizado</th>
              </tr>
            </thead>
            <tbody>
              {sessions.map((s) => (
                <tr key={s.key} title={s.key}>
                  <td>
                    <span className={s.active ? "dot on" : "dot"} /> {s.active ? "executando" : "parado"}
                  </td>
                  <td>{s.agentId}</td>
                  <td>{s.kind}</td>
                  <td>{s.model || "-"}</td>
                  <td className="num">{s.tokens === null ? "-" : number(s.tokens)}</td>
                  <td>{time(s.updatedAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
