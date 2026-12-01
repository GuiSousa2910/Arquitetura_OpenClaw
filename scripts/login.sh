#!/usr/bin/env bash
# Interactive sign-in for every subscription. No secret is written to this repository.
# Usage: login.sh            run all steps
#        login.sh 2 5        run only steps 2 and 5
export NVM_DIR="$HOME/.nvm"
. "$NVM_DIR/nvm.sh"
nvm use 26 >/dev/null

declare -a TITLES=(
  "OpenClaw -> ChatGPT / Codex (conta ChatGPT)"
  "OpenClaw -> GitHub Copilot (conta <conta-copilot>)"
  "Codex CLI -> ChatGPT"
  "Claude Code CLI -> assinatura Claude (opcional)"
  "Copilot CLI -> GitHub (conta <conta-copilot>)"
)
declare -a CMDS=(
  "openclaw models auth login --provider openai --method device-code"
  "openclaw models auth login --provider github-copilot --method device"
  "codex login"
  "claude auth login --claudeai"
  "copilot login --device-code"
)

steps=("$@")
[ ${#steps[@]} -eq 0 ] && steps=(1 2 3 4 5)

declare -a RESULT=()
for n in "${steps[@]}"; do
  i=$((n - 1))
  printf '\n=== [%s/5] %s\n' "$n" "${TITLES[$i]}"
  read -r -p "Enter para iniciar, p para pular: " answer
  if [ "$answer" = "p" ]; then RESULT+=("$n pulado"); continue; fi
  if ${CMDS[$i]}; then RESULT+=("$n ok"); else RESULT+=("$n FALHOU"); fi
done

printf '\n=== Resumo\n'
printf '%s\n' "${RESULT[@]}"
