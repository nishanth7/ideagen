#!/usr/bin/env bash
set -euo pipefail

APP_DIR="${APP_DIR:-$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)}"
BRANCH="${BRANCH:-main}"

echo "==> [Deploy] Using APP_DIR=$APP_DIR (branch: $BRANCH)"
cd "$APP_DIR"

echo "==> [Deploy] Syncing tracked files with origin/$BRANCH..."
git fetch origin "$BRANCH"
git checkout -B "$BRANCH" "origin/$BRANCH"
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
pm2 startOrRestart ecosystem.config.cjs --update-env
pm2 save

echo "==> [Deploy] Completed successfully at $(date -u +"%Y-%m-%dT%H:%M:%SZ")"
