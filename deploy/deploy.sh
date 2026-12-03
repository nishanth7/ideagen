#!/usr/bin/env bash
set -euo pipefail

APP_DIR="${APP_DIR:-$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)}"
BRANCH="${BRANCH:-main}"

# Node, npm and pm2 come from nvm on the VM, which non-interactive SSH shells don't load.
export NVM_DIR="${NVM_DIR:-$HOME/.nvm}"
if [ -s "$NVM_DIR/nvm.sh" ]; then
  # shellcheck disable=SC1091
  . "$NVM_DIR/nvm.sh"
fi

echo "==> [Deploy] Using APP_DIR=$APP_DIR (branch: $BRANCH)"
cd "$APP_DIR"

echo "==> [Deploy] Syncing tracked files with origin/$BRANCH..."
git fetch origin "$BRANCH"
# The VM checkout is deploy-only: local edits (e.g. the Angular CLI writing angular.json) are discarded.
git checkout -f -B "$BRANCH" "origin/$BRANCH"
git reset --hard "origin/$BRANCH"

echo "==> [Deploy] Installing backend dependencies..."
cd "$APP_DIR/backend"
npm install --omit=dev

echo "==> [Deploy] Installing frontend dependencies & building static bundle..."
cd "$APP_DIR/frontend"
npm install
npm run build

echo "==> [Deploy] Restarting production server via PM2 (serves API + built Angular on PORT)..."
cd "$APP_DIR"
pm2 delete painpoint-frontend 2>/dev/null || true
pm2 startOrRestart ecosystem.config.cjs --only painpoint-backend --update-env

# Micro-SaaS factory processes run only once FACTORY_DOMAIN is configured on this VM.
if grep -Eq '^[[:space:]]*FACTORY_DOMAIN=[^[:space:]#]+' "$APP_DIR/backend/.env" 2>/dev/null; then
  echo "==> [Deploy] FACTORY_DOMAIN set: starting factory-public and factory-worker..."
  pm2 startOrRestart ecosystem.config.cjs --only factory-public,factory-worker --update-env
else
  echo "==> [Deploy] FACTORY_DOMAIN not set: factory processes stay off."
  pm2 delete factory-public factory-worker 2>/dev/null || true
fi
pm2 save

echo "==> [Deploy] Completed successfully at $(date -u +"%Y-%m-%dT%H:%M:%SZ")"
