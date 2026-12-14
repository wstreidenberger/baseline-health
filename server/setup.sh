#!/usr/bin/env bash
# Baseline Cloud: Ein-Befehl-Setup für Linux und macOS (Windows: setup.ps1).
# Aufruf im Ordner server:  ./setup.sh [Optionen]
#   ./setup.sh --dry-run                       nur anzeigen, was passieren würde
#   ./setup.sh --check                         nur Status
#   ./setup.sh --google-client-id <id>         mit Google-Login
#   ./setup.sh --domain cloud.example.de --email cloudflare --email-from "Baseline <login@example.de>"
# Alle Optionen: node scripts/setup.mjs --help
set -euo pipefail
cd "$(dirname "$0")"

if ! command -v node >/dev/null 2>&1; then
  echo "Node.js 22 oder neuer ist nicht installiert (https://nodejs.org)." >&2
  exit 1
fi
major="$(node -p "process.versions.node.split('.')[0]")"
if [ "${major}" -lt 22 ]; then
  echo "Node.js 22 oder neuer wird gebraucht (gefunden: $(node -v))." >&2
  exit 1
fi

if [ ! -d node_modules/wrangler ]; then
  echo "Abhängigkeiten werden installiert (npm ci) ..."
  npm ci
fi

exec node scripts/setup.mjs "$@"
