import { number, time, type Usage as Data, usePolling } from "./api.ts";

function Meter({ label, percent, threshold, detail }: { label: string; percent: number; threshold: number; detail?: string }) {
  const over = percent >= threshold;
  return (
    <div className="meter">
      <div>
        <span>{label}</span>
        <strong>
          {over && "⚠ "}
          {number(percent < 10 ? percent : Math.round(percent))}%{over && " acima do limite"}
        </strong>
      </div>
      <div className="track" role="meter" aria-label={label} aria-valuenow={Math.round(percent)} aria-valuemin={0} aria-valuemax={100}>
        <div className={over ? "fill over" : "fill"} style={{ width: `${Math.min(percent, 100)}%` }} />
      </div>
      {detail && <small>{detail}</small>}
    </div>
  );
}

function Daily({ days }: { days: { date: string; value: number }[] }) {
  const max = Math.max(...days.map((d) => d.value), 1);
  return (
    <figure>
      <figcaption>Tokens por dia no mês (máximo {number(max)})</figcaption>
      <div className="bars">
        {days.map((d) => (
          <div key={d.date} className="bar" tabIndex={0} data-tip={`${d.date}: ${number(d.value)} tokens`}>
            <div style={{ height: `${(d.value / max) * 100}%` }} />
          </div>
        ))}
      </div>
      <div className="axis">
        <span>{days[0]?.date}</span>
        <span>{days.at(-1)?.date}</span>
      </div>
    </figure>
  );
}

export function Usage({ threshold }: { threshold: number }) {
  const { data, error } = usePolling<Data>("/usage", 60_000);
  if (error) return <p className="notice bad">{error}</p>;
  if (!data) return <p>Carregando…</p>;
  const days = data.daily.map((d) => ({ date: d.date, value: d.tokens ?? d.totalTokens ?? 0 }));
  const { credits, monthlyCredits, unpriced } = data.copilot;
  const copilot = data.providers.find((p) => p.provider === "github-copilot");
  const premium = copilot?.windows.find((w) => w.label === "Premium");
  return (
    <>
      <section>
        <h2>Cotas das assinaturas</h2>
        {data.providers.length === 0 && <p className="empty">Nenhum provedor informou cota. Confira os logins.</p>}
        <div className="cards">
          {data.providers
            .filter((p) => p.provider !== "github-copilot")
            .map((p) => (
              <article key={p.provider}>
                <h3>
                  {p.displayName} {p.plan && <small>{p.plan}</small>}
                </h3>
                {p.error && <p className="notice bad">{p.error}</p>}
                {p.windows.map((w) => (
                  <Meter
                    key={w.label}
                    label={`Janela ${w.label}`}
                    percent={w.usedPercent}
                    threshold={threshold}
                    detail={w.resetAt ? `Renova em ${time(w.resetAt)}` : w.resetText && `Renova em ${w.resetText}`}
                  />
                ))}
                {!p.error && p.windows.length === 0 && <p className="empty">Sem janelas de cota.</p>}
              </article>
            ))}
          <article>
            <h3>
              GitHub Copilot <small>{copilot?.plan}</small>
            </h3>
            {copilot?.error && <p className="notice bad">{copilot.error}</p>}
            {premium && (
              <Meter
                label={`Créditos de IA: cerca de ${number((premium.usedPercent / 100) * monthlyCredits)} de ${number(monthlyCredits)}`}
                percent={premium.usedPercent}
                threshold={threshold}
                detail="Informado pelo GitHub para a conta toda, incluindo o VS Code. Precisão de 0,1%."
              />
            )}
            <small>Desse total, pelo OpenClaw neste mês: {number(credits)} créditos (estimativa).</small>
            {data.fusion.runs > 0 && (
              <small>
                Fusion: {data.fusion.runs} execuções, {number(data.fusion.credits)} créditos. Modelos escolhidos:{" "}
                {Object.entries(data.fusion.models)
                  .map(([model, times]) => `${model} (${times})`)
                  .join(", ")}
              </small>
            )}
            {unpriced.length > 0 && (
              <p className="notice warn">⚠ Sem custo completo (a estimativa fica abaixo do real): {unpriced.join(", ")}</p>
            )}
          </article>
        </div>
      </section>
      <section>
        <h2>Tokens</h2>
        {days.length > 0 && <Daily days={days} />}
        <div className="scroll">
          <table>
            <thead>
              <tr>
                <th>Modelo</th>
                <th className="num">Entrada</th>
                <th className="num">Saída</th>
                <th className="num">Cache lido</th>
                <th className="num">Cache escrito</th>
                <th className="num">Total</th>
              </tr>
            </thead>
            <tbody>
              {data.models.map((m) => (
                <tr key={`${m.provider}/${m.model}`}>
                  <td>
                    {m.provider}/{m.model}
                  </td>
                  <td className="num">{number(m.input)}</td>
                  <td className="num">{number(m.output)}</td>
                  <td className="num">{number(m.cacheRead)}</td>
                  <td className="num">{number(m.cacheWrite)}</td>
                  <td className="num">{number(m.total)}</td>
                </tr>
              ))}
              {data.models.length === 0 && (
                <tr>
                  <td colSpan={6} className="empty">
                    Sem consumo neste mês.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <p className="empty">Tarefas delegadas aos programas oficiais (ACP, como o Claude) podem não aparecer aqui.</p>
      </section>
    </>
  );
}
