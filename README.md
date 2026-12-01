# Maestro

Painel local para o OpenClaw com várias assinaturas de IA. Contexto em [PROJETO.md](PROJETO.md).

## Uso diário
No Windows (PowerShell), copie o atalho uma vez e rode. Ele inicia o Ubuntu, os serviços e abre o painel:

    Copy-Item "\\wsl.localhost\Ubuntu\home\usuario\projects\openclaw-maestro\scripts\start.ps1" "$env:USERPROFILE\maestro.ps1"
    & "$env:USERPROFILE\maestro.ps1"

- Painel: http://127.0.0.1:5180
- Chat do OpenClaw: `openclaw dashboard` no Ubuntu.

## Primeira configuração
1. `scripts/login.sh` faz os logins. `scripts/login.sh 2 5` repete só os passos 2 e 5.
2. No painel, em **Agentes e roteamento**, clique em **Sugerir cadeias**, revise e salve.
3. Em **Assinaturas**, ajuste os créditos mensais do Copilot. Preços só são necessários para substituir o cálculo do OpenClaw.

## Claude
A cota do Claude vem do próprio programa (`claude -p "/usage"`). Os modelos Claude vêm do login do Claude CLI,
cadastrado como provedor. O cadastro só funciona com a gateway parada:

    systemctl --user stop openclaw-maestro openclaw-gateway
    openclaw models auth login --provider anthropic --method cli --agent main
    systemctl --user start openclaw-gateway openclaw-maestro

## Copilot Fusion
O plugin em `plugin/copilot-fusion` roda o Copilot CLI sem permissão de gravar arquivos ou executar comandos.
Instalação (o `--force` confirma a instalação de um plugin local, fora do catálogo revisado do OpenClaw):

    openclaw plugins install --link ~/projects/openclaw-maestro/plugin/copilot-fusion --force
    openclaw plugins enable copilot-fusion

Por padrão ele lê a pasta do agente e `~/projects`. Para liberar a leitura de outras pastas:

    openclaw config set plugins.entries.copilot-fusion.config.directories '["/home/usuario/projects","/mnt/c/caminho/do/projeto"]' --strict-json
    systemctl --user restart openclaw-gateway

Cada pedido ao Fusion é independente: ele não lembra da conversa anterior. Os créditos gastos ficam em
`~/.openclaw-maestro/fusion-usage.jsonl` e aparecem em **Consumo**.

## O que o painel grava
- `~/.openclaw-maestro/maestro.json`: a sua configuração.
- `~/.openclaw/openclaw.json`: modelos de cada agente, via `openclaw config patch`. Há cópia anterior em `~/.openclaw-maestro/backups/`.
- `AGENTS.md` de cada agente: somente o bloco entre `maestro:start` e `maestro:end`.

## Desenvolvimento
    npm test
    npm run typecheck
    ./scripts/install-service.sh
