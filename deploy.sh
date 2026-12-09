#!/bin/bash
# Geen -x: de trace toont anders elke waarde uit .env, geheimen inbegrepen.

# Deployment script for fietsersbond app
# Usage: DEPLOYMENT_TARGET=user@host:/path/to/deploy ./deploy.sh

set -e

# .env is optional: CI providers set DEPLOYMENT_TARGET etc. directly as secrets
if [ -f ./.env ]; then
  . ./.env
fi

if [ -z "$DEPLOYMENT_TARGET" ]; then
  echo "DEPLOYMENT_TARGET environment variable is not set."
  exit 1
fi


# SKIP_BUILD=1 deploys an existing build, e.g. the one CI already tested
if [ "${SKIP_BUILD:-}" = "1" ]; then
  if [ ! -f .output/server/index.mjs ]; then
    echo "SKIP_BUILD=1, but .output/server/index.mjs is missing."
    exit 1
  fi
else
  npm run build
fi

# Update package.json on remote
rsync -avz package.json "$DEPLOYMENT_TARGET/package.json"


# Update .output contents on remote (server/, public/, nitro.json).
# server/node_modules is part of the build: Nitro generates files there (e.g.
# vue/index.mjs) that cannot be installed from npm, so it must not be reinstalled.
rsync -avz --delete .output/server/ "$DEPLOYMENT_TARGET/server/"
rsync -avz .output/public/ "$DEPLOYMENT_TARGET/public/"
rsync -avz .output/nitro.json "$DEPLOYMENT_TARGET/nitro.json"

# Sync migration files and script to remote
rsync -avz server/database/ "$DEPLOYMENT_TARGET/server/database/"

# echo "Running database migrations on remote..."
# ssh "${DEPLOYMENT_TARGET%%:*}" "cd ${DEPLOYMENT_TARGET##*:} && node --import tsx/esm server/database/runMigrations.ts"

# ssh runs a non-interactive shell, which skips ~/.bashrc (and thus nvm) by default, so source nvm explicitly
NVM_INIT='export NVM_DIR="$HOME/.nvm"; [ -s "$NVM_DIR/nvm.sh" ] && \. "$NVM_DIR/nvm.sh"'

# Herstart alleen deze app; andere apps van hetzelfde account blijven draaien.
# Zonder PM2_APP_NAME worden alle apps herstart, zoals voorheen.
PM2_TARGET="${PM2_APP_NAME:-all}"
echo "Restarting PM2 app '$PM2_TARGET' on remote..."
ssh "${DEPLOYMENT_TARGET%%:*}" "$NVM_INIT; pm2 restart '$PM2_TARGET'"

echo "Deployment and restart complete."
