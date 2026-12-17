#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BACKEND_DIR="$ROOT_DIR/backend"
FRONTEND_DIR="$ROOT_DIR/frontend"

echo "==> Running backend checks"
if [[ ! -x "$BACKEND_DIR/.venv/bin/pytest" ]]; then
  echo "Error: $BACKEND_DIR/.venv/bin/pytest not found."
  exit 1
fi

(cd "$BACKEND_DIR" && ./.venv/bin/pytest)

if [[ -x "$BACKEND_DIR/.venv/bin/ruff" ]]; then
  (cd "$BACKEND_DIR" && ./.venv/bin/ruff check app tests)
fi

if [[ -x "$BACKEND_DIR/.venv/bin/mypy" ]]; then
  (cd "$BACKEND_DIR" && ./.venv/bin/mypy app)
fi

echo "==> Running frontend checks"
if [[ ! -d "$FRONTEND_DIR/node_modules" ]]; then
  echo "Error: $FRONTEND_DIR/node_modules not found."
  exit 1
fi

(cd "$FRONTEND_DIR" && npm test)
(cd "$FRONTEND_DIR" && npm run typecheck)
(cd "$FRONTEND_DIR" && npm run build)

echo "==> All verification checks passed."
