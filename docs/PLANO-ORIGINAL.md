# Plano: OpenClaw "Maestro" — orquestração multi-assinatura (Codex + Copilot + Claude)

## Contexto
Hoje o usuário usa uma assinatura de IA por vez e espera a cota de uma acabar para passar à outra. Resultado: tempo ocioso e tokens caros gastos em tarefas simples.
Objetivo: instalar o OpenClaw no PC, ligar as assinaturas como provedores e criar agentes especializados. Cada tipo de tarefa vai para o modelo mais adequado e mais barato. Quando a cota de uma assinatura acabar, o trabalho cai automaticamente para outra. Um painel web próprio mostra os agentes executando, o consumo por assinatura e permite configurar tudo.

Assinaturas (decisões do usuário):
- **Codex / ChatGPT**: assinatura principal.
- **GitHub Copilot (empresa)**: é a única conta Copilot. O usuário confirmou que a política permite usá-la em qualquer projeto.
- **Claude**: temporária, pode ser cancelada. Entra como provedor **removível**: nenhum agente depende só dela, e todos têm fallback.
- Um 4º provedor eventual (ex.: Gemini) entra pelo mesmo mecanismo de "slot de assinatura".

Estado da máquina (verificado): Windows 11, 13,6 GB RAM, WSL2 Ubuntu instalado (parado), Node 22.14 no Windows, `codex-cli 0.163.0` logado (`~/.codex/auth.json`), Claude Code 2.1.197, Git, Python 3.11, VS Code. Faltam: OpenClaw, Copilot CLI, gh, Docker.
Ambiente escolhido: **WSL2 Ubuntu**.

Fatos do OpenClaw (docs.openclaw.ai, versão estável v2026.11.12):
- Requer Node 24.22.1+ ou 26.12.1+.
- Gateway na porta 18789. Control UI em `http://127.0.0.1:18789/` com login por token.
- Config em `~/.openclaw/openclaw.json` (JSON5, com hot reload).
- Provedores: `openai` (OAuth ChatGPT; `openai-codex` virou legado), `github-copilot` (device login), `anthropic` (API key, setup-token ou reuso do Claude CLI).
- Multi-agente: `agents.entries` (`agents.list` virou legado), `model: {primary, fallbacks}`, `subagents`.
- ACP via plugin `@openclaw/acpx`: delega para os CLIs codex, claude e copilot.
- Uso via RPC WebSocket: `usage.status`, `usage.cost`, `sessions.usage`, `sessions.usage.timeseries`, `models.list`.

## Arquitetura de papéis (agentes)

| Agente | Função | Primário | Fallbacks | Por quê |
|---|---|---|---|---|
| `maestro` (main) | Recebe pedido, planeja, quebra em subtarefas, roteia | `openai/gpt-5.5` (Codex) | copilot GPT topo, claude | Melhor raciocínio na assinatura principal; só planeja, não executa (poucos tokens) |
| `arquiteto` | Arquitetura, decisões de design, revisão de plano | Claude Opus (enquanto existir) | `openai/gpt-5.5`, copilot claude-sonnet | Uso pontual, alto valor |
| `backend` | Implementação backend / APIs / dados | ACP `codex` CLI | `openai/...codex`, copilot | O Codex CLI é o mais forte em execução de código e usa a cota principal |
| `frontend` | UI, CSS, componentes | `github-copilot/claude-sonnet-*` | claude-cli, openai | Modelo Claude via Copilot poupa Codex e Claude |
| `testes` | Gera e roda testes, QA | Copilot modelo "incluído" (multiplicador 0x) | copilot sonnet, openai mini | Volume alto, baixo raciocínio, custo ~zero |
| `revisor` | Code review cruzado | Família ≠ autor (regra: se o autor foi Codex, revisa Claude/Copilot, e vice-versa) | — | Modelos diferentes pegam erros diferentes |
| `rapido` | Commits, docs, resumos, renomear, perguntas curtas | Copilot 0x / `openai` mini | — | Não gastar modelo topo em trivialidade |

Regras de economia aplicadas no `maestro` (AGENTS.md gerado pelo painel):
1. **Escalonamento por nível**: trivial vai para `rapido`. Padrão vai para o especialista. Só o que é difícil ou ambíguo vai para o `arquiteto`.
2. **Planejar uma vez, executar barato**: o plano sai do modelo topo, e cada subtarefa roda com contexto mínimo (só arquivos citados).
3. **Failover por cota**: o painel lê `usage.status`. Se uma janela de cota passar de 85%, o painel reordena os `fallbacks` daquele provedor no `openclaw.json`; o hot reload aplica a mudança. Assim um provedor não fica esperando o outro.
4. **Copilot premium requests**: priorizar modelos com multiplicador 0x. Os premium ficam reservados para `frontend` e `revisor`. O painel conta requisições por modelo × multiplicador (estimativa local, porque a doc não detalha a cota do Copilot).
5. **Contexto enxuto**: AGENTS.md curto por agente e skills explícitas por agente (a lista substitui a padrão), para evitar prompt inchado.

## Fases de execução

### F0 — Pré-requisitos no WSL
- Iniciar o Ubuntu. Rodar `sudo apt update && sudo apt upgrade`. Instalar `build-essential git curl`. Habilitar systemd em `/etc/wsl.conf` se faltar.
- Instalar o Node 26 LTS via `nvm` no WSL. O Node do Windows não é usado.
- Instalar no WSL: `@openai/codex` CLI, Claude Code CLI e GitHub Copilot CLI (`npm i -g @github/copilot`). São usados pelo ACP.

### F1 — Instalar o OpenClaw
- Baixar `https://openclaw.ai/install.sh` para um arquivo, **ler o script** e só então executar. Alternativa: `npm install -g openclaw@latest`.
- `openclaw onboard --install-daemon` (gateway como serviço systemd do usuário).
- `openclaw doctor --fix`, `openclaw gateway status`. Confirmar que `http://127.0.0.1:18789/` abre no navegador do Windows.
- Segurança: `openclaw exec-policy preset cautious`. O padrão do host é `full`, sem aprovação. ACP com `permissionMode: approve-reads`. Workspaces dos agentes ficam em `~/.openclaw/workspace-*`.

### F2 — Ligar assinaturas (o usuário faz os logins; nenhuma chave passa pelo chat)
- Codex: `openclaw models auth login --provider openai`. O usuário conclui o OAuth no navegador.
- Copilot: `openclaw models auth login --provider github-copilot --method device`. Se a empresa usar GHE.com, usar `device-enterprise`. O usuário digita o código no GitHub.
- Claude (opcional/removível): antes, o usuário confirma a política atual da Anthropic para uso de assinatura em ferramenta de terceiros. A doc do OpenClaw diz que é permitido desde jun/2026, mas houve banimento em fev/2026. Se ok: `openclaw models auth login --provider anthropic --method cli`. Se não: o Claude entra só via ACP (CLI oficial `claude`) ou fica de fora.
- ACP: `openclaw plugins install @openclaw/acpx`. Configurar `acp.allowedAgents: ["codex","claude","copilot"]`. Validar com `/acp doctor`.
- `openclaw models status` e `openclaw models list` para registrar o catálogo real do Copilot da empresa. Os modelos disponíveis dependem da política da org.

### F3 — Configurar agentes
- Criar os 7 agentes (`openclaw agents add <id> --workspace ... --model ...`) e ajustar `agents.entries` no `openclaw.json`: primário, fallbacks, `subagents.allowAgents` no `maestro` e `maxSpawnDepth: 2`.
- Escrever `AGENTS.md` / `SOUL.md` por agente com a função e as regras de roteamento acima.
- Criar `PROJETO.md` de contexto global com as assinaturas, a regra "Claude é temporário" e a política de custo.

### F4 — Painel próprio "Maestro" (app web local)
Local: `~/projects/openclaw-maestro` no WSL (acessível pelo Windows em `\\wsl$\Ubuntu\...`). Versionado com git.
Stack: Node 26 + TypeScript. Backend Fastify, frontend React + Vite, SQLite (`better-sqlite3`) para histórico. Porta 5180 em loopback.
- **Backend (`server/`)**
  - `gateway-client.ts`: cliente WebSocket da Gateway (handshake por token, conforme docs `gateway/protocol/auth`). Expõe `usage.status`, `usage.cost`, `sessions.usage(.timeseries)`, `models.list` e a lista de sessões ativas.
  - `config-store.ts`: lê e escreve `agents.entries` no `~/.openclaw/openclaw.json` (backup antes de cada escrita, validação JSON5). Usa a CLI `openclaw config set` quando possível.
  - `quota-router.ts`: a cada 60 s grava snapshot de uso no SQLite e aplica a regra de failover por cota (reordena os fallbacks).
  - `routing-matrix.ts`: matriz tipo-de-tarefa → agente/modelo, editável. Gera a seção de roteamento do AGENTS.md do `maestro`.
- **Frontend (`web/`)**: quatro telas.
  - **Agentes ao vivo**: sessões em execução, agente, modelo, tokens e status.
  - **Assinaturas**: cotas e janelas por provedor, gráfico de tokens/dia, contador de premium requests do Copilot.
  - **Agentes & Roteamento**: escolher modelo primário e fallbacks por agente (drop-down do `models.list`) e editar a matriz de tarefas.
  - **Slots de assinatura**: ativar ou desativar provedores (ex.: desligar o Claude remove ele de todas as cadeias com um clique).
- Iniciar como serviço systemd do usuário junto da gateway.

### F5 — Verificação
- `openclaw doctor`, `openclaw models status`, `/acp doctor` sem erros.
- Teste ponta a ponta na Control UI: pedir ao `maestro` "crie uma API todo + tela + testes". Confirmar que ele spawna `backend` (codex), `frontend` (copilot) e `testes`, e que cada sessão aparece no painel com o modelo certo.
- Failover: desativar temporariamente o slot `openai` no painel e confirmar que o `maestro` cai para o fallback.
- Uso: comparar os números do painel com `openclaw status --usage` e `/usage cost`.
- Painel: testes unitários do `config-store` (backup + round-trip JSON5) e do `quota-router` (limiar de 85%).

## O que o usuário precisará fazer
- Concluir 2 a 3 logins interativos (OAuth do ChatGPT, device code do GitHub e, se aprovado, Claude). Nenhuma senha ou chave é enviada no chat.
- Confirmar a política da Anthropic antes de ligar o Claude por assinatura.
- Informar se o Copilot da empresa é GitHub.com ou GHE.com (aparece no login).

## Riscos e observações
- O token do Copilot fica **sem criptografia** em `~/.openclaw`. Isso é aceitável apenas em máquina pessoal.
- Sandbox desligado por padrão. Os agentes podem acessar arquivos fora do workspace. Mitigação: exec policy `cautious` e ACP `approve-reads`. Docker fica para depois.
- A cota do Copilot não é detalhada pela doc, então o contador de premium requests é uma estimativa.
- Nomes de modelos citados são da doc atual; o catálogo real é lido em F2 e o painel usa os nomes reais.
