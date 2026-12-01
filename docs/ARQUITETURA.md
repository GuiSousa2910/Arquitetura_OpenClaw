# Arquitetura: OpenClaw + Maestro

Estado em 1º de dezembro de 2026. Nomes de contas, pessoas e projetos são substituídos na exportação.

## Visão geral

    Windows
    ├─ Navegador ── chat do OpenClaw ......... http://127.0.0.1:18789
    │            └─ painel Maestro ........... http://127.0.0.1:5180
    ├─ Pastas dos projetos ................... montadas no WSL em /mnt/c/...
    └─ WSL2 (Ubuntu)
       ├─ openclaw-gateway.service ........... agentes, conversas, permissões
       │   ├─ openai/*         -> Codex (conta ChatGPT)
       │   ├─ github-copilot/* -> API do Copilot
       │   ├─ anthropic/*      -> Claude CLI oficial
       │   └─ copilot-fusion/* -> plugin deste repositório -> Copilot CLI
       └─ openclaw-maestro.service ........... painel, troca por cota, histórico

## Componentes

| Componente | Onde | Função |
|---|---|---|
| OpenClaw 2026.11.12 | npm global (Node 26) | Gateway e agentes |
| Maestro | `server/`, `web/` | Painel (Fastify + React), SQLite do Node |
| Plugin Copilot Fusion | `plugin/copilot-fusion/` | Backend de CLI somente leitura |
| Configuração do usuário | `~/.openclaw-maestro/maestro.json` | Agentes, cadeias, tarefas, projetos |
| Configuração do OpenClaw | `~/.openclaw/openclaw.json` | Gravada pelo Maestro com `config patch` |
| Instruções dos agentes | `AGENTS.md` de cada pasta | Bloco gerado entre `maestro:start` e `maestro:end` |

## Agentes

| Agente | Principal | Reservas | Effort | Escrita |
|---|---|---|---|---|
| main (coordena) | openai/gpt-6.2-sol | copilot gpt-6.2-sol | medium | sim |
| fusion (planeja) | copilot-fusion/high | copilot gpt-6.2-sol | nível do Fusion | não |
| arquiteto | anthropic/claude-opus-5-5 | openai gpt-6.2-astra, copilot claude-opus-5.5 | high | não |
| revisor | anthropic/claude-sonnet-5-5 | copilot claude-sonnet-5.5, openai gpt-6.2-sol | high | não |
| backend | openai/gpt-6.2-sol | copilot claude-sonnet-5.5 | medium | sim |
| frontend | copilot claude-sonnet-5.5 | openai gpt-6.2-sol | medium | sim |
| testes | copilot claude-haiku-5.5 | openai gpt-6-luna | low | sim |
| rapido | openai/gpt-6-luna | copilot claude-haiku-5.5 | low | sim |

A fonte atual é o painel; um retrato fica em `openclaw/maestro.settings.json`.

## Fluxo de um pedido
1. O pedido chega ao `main` pelo chat.
2. Em tarefa não trivial, o `main` pede o plano ao `fusion`.
3. O `main` delega com `sessions_spawn`, passando a pasta do projeto (`cwd`) e o effort da regra.
4. Tarefa em dois projetos: um subagente por pasta, em paralelo.
5. A revisão usa outra família de modelo.

## Troca por cota
A cada 60 segundos o Maestro lê as cotas. Assinatura acima do limite (85%) vai para o fim das cadeias.
Desligar uma assinatura no painel a retira de todas. Leitura com erro mantém o último valor até a janela renovar.
A cota do Claude vem de `claude -p "/usage"`.

## Economia medida (pedido trivial, tokens de entrada)

| Caso | Antes | Depois |
|---|---|---|
| rapido, contexto enxuto | 24.982 | 7.111 |
| main, contexto enxuto | 34.823 | 16.919 |

Delegar custa mais que pedir direto em tarefa pequena. Nenhuma tarefa real de código foi medida.
O Fusion gastou de 0,5 a 1,5 crédito por pedido pelo OpenClaw (0,13 direto no Copilot CLI); a causa não foi investigada.

## Segurança
- Gateway e painel escutam só em `127.0.0.1`; o painel recusa outro `Host` e escrita de outra origem.
- Comandos fora da lista permitida pedem aprovação; sem ninguém para aprovar, são negados.
- **Gravar arquivos não pede aprovação** nos agentes com escrita. `arquiteto`, `revisor` e `fusion` não gravam.
- Sandbox desligado: um agente com escrita alcança arquivos fora da própria pasta.
- O código lido por um agente é enviado à assinatura do modelo dele.
- Tokens do Copilot ficam sem criptografia em `~/.openclaw` e `~/.copilot`.

## Reinstalar do zero
1. WSL2 Ubuntu com systemd. Node 26 pelo `nvm`.
2. `npm install -g openclaw@2026.11.12 --allow-scripts=openclaw`
3. `npm install -g @openai/codex @anthropic-ai/claude-code @github/copilot`
4. `openclaw onboard --non-interactive --accept-risk --mode local --auth-choice skip --gateway-bind loopback --gateway-auth token --install-daemon` (leia o aviso de risco antes).
5. Com a gateway parada: `openclaw exec-policy preset cautious`.
6. `openclaw plugins install @openclaw/acpx` e `openclaw plugins install @openclaw/codex`.
7. `scripts/login.sh` e, para o Claude, o comando do README.
8. Plugin Fusion: comandos no README.
9. `scripts/install-service.sh`, abrir o painel, **Sugerir cadeias**, revisar e salvar.

## Não testado
- Aprovação de comandos pela tela do chat.
- `scripts/start.ps1` e o botão **Salvar e aplicar** clicado na tela (a mesma API foi usada).
- Troca real por limite de cota (coberta por testes automatizados).
- Programas `codex` e `copilot` via ACP.
