import type { Settings } from "../../server/types.ts";
import type { Edit } from "./App.tsx";

export function Projects({ settings, edit }: { settings: Settings; edit: Edit }) {
  const projects = settings.projects ?? [];
  return (
    <section>
      <h2>Projetos</h2>
      <p className="empty">
        Os agentes passam a conhecer cada projeto pelo nome. Cole o caminho do Windows; ele é convertido ao salvar. Para
        trabalhar em dois ao mesmo tempo, cite os dois no pedido.
      </p>
      <p className="notice warn">
        ⚠ O código lido por um agente é enviado à assinatura do modelo dele. Confira se a política da empresa permite
        usar contas pessoais com esse código.
      </p>
      {projects.map((project, i) => (
        <p className="route" key={i}>
          <input
            aria-label="Nome do projeto"
            placeholder="nome"
            value={project.name}
            onChange={(e) => edit((d) => (d.projects![i].name = e.target.value))}
          />
          <input
            aria-label="Pasta do projeto"
            placeholder="C:\Users\...\Documents\projeto"
            value={project.path}
            onChange={(e) => edit((d) => (d.projects![i].path = e.target.value))}
          />
          <button aria-label="Tirar" onClick={() => edit((d) => d.projects!.splice(i, 1))}>
            ✕
          </button>
        </p>
      ))}
      <button onClick={() => edit((d) => (d.projects ??= []).push({ name: "", path: "" }))}>Adicionar projeto</button>
    </section>
  );
}
