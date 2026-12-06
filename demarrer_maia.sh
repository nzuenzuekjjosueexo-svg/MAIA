#!/usr/bin/env bash
set -e
cd "$(dirname "$0")"

echo "============================================"
echo "  MAIA - Multi-Agent Intelligent Assistant"
echo "============================================"

if ! command -v node >/dev/null 2>&1 || ! command -v npm >/dev/null 2>&1; then
  echo "[ERREUR] Node.js (et npm) doivent etre installes : https://nodejs.org"
  exit 1
fi

if [ ! -d "node_modules" ]; then
  echo "[1/2] Installation des dependances..."
  npm install
else
  echo "[1/2] Dependances deja installees."
fi

echo "[2/2] Demarrage de MAIA sur http://localhost:3000 ..."
(
  sleep 3
  if command -v xdg-open >/dev/null 2>&1; then
    xdg-open "http://localhost:3000" >/dev/null 2>&1 || true
  elif command -v open >/dev/null 2>&1; then
    open "http://localhost:3000" >/dev/null 2>&1 || true
  fi
) &

npm run dev
