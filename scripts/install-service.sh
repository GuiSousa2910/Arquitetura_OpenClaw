#!/usr/bin/env bash
# Builds the panel and runs it as a systemd user service next to the OpenClaw gateway.
set -euo pipefail
export NVM_DIR="$HOME/.nvm"
. "$NVM_DIR/nvm.sh"
nvm use 26 >/dev/null
repo="$(cd "$(dirname "$0")/.." && pwd)"
cd "$repo"
npm ci
npm run build
unit="$HOME/.config/systemd/user/openclaw-maestro.service"
mkdir -p "$(dirname "$unit")"
cat > "$unit" <<UNIT
[Unit]
Description=Maestro panel for OpenClaw
After=openclaw-gateway.service

[Service]
WorkingDirectory=$repo
ExecStart=$(command -v node) $repo/server/index.ts
Restart=on-failure
RestartSec=5

[Install]
WantedBy=default.target
UNIT
systemctl --user daemon-reload
systemctl --user enable openclaw-maestro.service
systemctl --user restart openclaw-maestro.service
echo "Maestro: http://127.0.0.1:${MAESTRO_PORT:-5180}"
