#!/usr/bin/env bash
set -euo pipefail

VPS_USER="${VPS_USER:-root}"
VPS_HOST="${VPS_HOST:-82.221.139.21}"
VPS_PATH="${VPS_PATH:-/var/www/puretide}"
PM2_APP="${PM2_APP:-puretide}"

SSH_TARGET="${VPS_USER}@${VPS_HOST}"
SSH_ARGS=()
if [[ -n "${SSH_KEY:-}" ]]; then
  SSH_ARGS=(-o BatchMode=yes -i "${SSH_KEY}")
  export RSYNC_RSH="ssh -o BatchMode=yes -i ${SSH_KEY}"
fi

echo "Checking persistent database configuration on VPS..."
ssh "${SSH_ARGS[@]}" "${SSH_TARGET}" "set -euo pipefail; grep -Fxq 'ORDERS_DB_PATH=${VPS_PATH}/data/orders.sqlite' '${VPS_PATH}/.env'; test -s '${VPS_PATH}/data/orders.sqlite'"

echo "Linting..."
npm run lint

echo "Cleaning local build cache..."
rm -rf .next

echo "Building locally..."
npm run build

if [[ ! -d .next/standalone ]]; then
  echo "Error: .next/standalone not found. Build may have failed."
  exit 1
fi

if [[ ! -f .next/standalone/node_modules/sql.js/dist/sql-wasm.wasm ]]; then
  echo "Error: sql.js WASM is missing from the standalone build."
  exit 1
fi

echo "Cleaning old build artifacts on VPS..."
# Stop only the managed PM2 app to reduce deploy blast radius
# Preserve data/ (orders.sqlite, optional orders.json) - only remove app artifacts
ssh "${SSH_ARGS[@]}" "${SSH_TARGET}" "pm2 stop \"${PM2_APP}\" || true && cd \"${VPS_PATH}\" && rm -rf node_modules .next/cache .next/server .next/standalone .next/static"

echo "Syncing build artifacts to ${SSH_TARGET}:${VPS_PATH}..."
# Do NOT sync standalone's node_modules (symlinks cause rsync "No such file or directory"). Server populates node_modules via npm install below.
rsync -avz --exclude='node_modules' .next/standalone/ "${SSH_TARGET}:${VPS_PATH}/.next/standalone/"
rsync -avz .next/static/ "${SSH_TARGET}:${VPS_PATH}/.next/static/"
rsync -avz public/ "${SSH_TARGET}:${VPS_PATH}/public/"
rsync -avz --delete ops/ "${SSH_TARGET}:${VPS_PATH}/ops/"
rsync -avz package.json package-lock.json "${SSH_TARGET}:${VPS_PATH}/"

echo "Installing and validating nginx configuration..."
ssh "${SSH_ARGS[@]}" "${SSH_TARGET}" "set -euo pipefail; NGINX_CONF=/etc/nginx/conf.d/puretide.conf; NGINX_BACKUP=/etc/nginx/conf.d/puretide.conf.deploy-backup; cp \"\${NGINX_CONF}\" \"\${NGINX_BACKUP}\"; restore_nginx() { mv -f \"\${NGINX_BACKUP}\" \"\${NGINX_CONF}\"; nginx -t; }; trap restore_nginx ERR; install -m 0644 \"${VPS_PATH}/ops/puretide.nginx.conf\" \"\${NGINX_CONF}\"; nginx -t; systemctl reload nginx; rm -f \"\${NGINX_BACKUP}\"; trap - ERR"

echo "Syncing static assets into standalone runtime..."
ssh "${SSH_ARGS[@]}" "${SSH_TARGET}" "set -euo pipefail; cd \"${VPS_PATH}\"; rm -rf .next/standalone/.next/static; mkdir -p .next/standalone/.next; cp -R .next/static .next/standalone/.next/static; rm -rf .next/standalone/public; cp -R public .next/standalone/public"

echo "Installing deps on VPS (standalone node_modules are symlinks; replace with real deps)..."
ssh "${SSH_ARGS[@]}" "${SSH_TARGET}" "cd \"${VPS_PATH}\" && rm -rf node_modules && npm cache clean --force && NODE_OPTIONS=\"--max-old-space-size=512\" npm install --omit=dev"

echo "Ensuring sql.js WASM exists inside standalone runtime..."
ssh "${SSH_ARGS[@]}" "${SSH_TARGET}" "set -euo pipefail; cd \"${VPS_PATH}\"; mkdir -p .next/standalone/node_modules/sql.js/dist; cp -f node_modules/sql.js/dist/sql-wasm.wasm .next/standalone/node_modules/sql.js/dist/sql-wasm.wasm"

echo "Ensuring data directory exists on VPS..."
ssh "${SSH_ARGS[@]}" "${SSH_TARGET}" "umask 077 && mkdir -p \"${VPS_PATH}/data\" && chmod 700 \"${VPS_PATH}/data\" && touch \"${VPS_PATH}/data/orders.sqlite\" && chmod 600 \"${VPS_PATH}/data/orders.sqlite\""
echo "Installing and verifying managed cron jobs..."
ssh "${SSH_ARGS[@]}" "${SSH_TARGET}" "set -euo pipefail; chmod 700 \"${VPS_PATH}/ops/run-cron.sh\"; install -m 0644 \"${VPS_PATH}/ops/puretide.cron\" /etc/cron.d/puretide; ((crontab -l 2>/dev/null || true) | grep -vE 'puretide\.ca/api/cron/(daily-labels|afternoon-labels|shipping-automation)' || true) > \"${VPS_PATH}/.deploy/root-crontab\"; crontab \"${VPS_PATH}/.deploy/root-crontab\"; if systemctl list-unit-files crond.service --no-legend 2>/dev/null | grep -q crond; then systemctl enable --now crond; systemctl is-active --quiet crond; else systemctl enable --now cron; systemctl is-active --quiet cron; fi"
echo "Validating production environment on VPS..."
ssh "${SSH_ARGS[@]}" "${SSH_TARGET}" "set -euo pipefail; cd \"${VPS_PATH}\"; test ! -e .env.local; test ! -e .env.production.local; test -f .env; grep -q '^NODE_ENV=production$' .env; grep -q '^APP_BASE_URL=https://puretide.ca$' .env; grep -q \"^ORDERS_DB_PATH=${VPS_PATH}/data/orders.sqlite\$\" .env; test -s \"${VPS_PATH}/data/orders.sqlite\"; grep -q '^AUTH0_DOMAIN=.' .env; grep -q '^AUTH0_CLIENT_ID=.' .env; grep -q '^AUTH0_CLIENT_SECRET=.' .env; grep -q '^AUTH0_SECRET=.' .env; grep -q '^DASHBOARD_AUTH0_EMAILS=.' .env; grep -q '^GOOGLE_SHEET_ID=.' .env; grep -q '^GOOGLE_SERVICE_ACCOUNT_EMAIL=.' .env; grep -q '^GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY=.' .env; grep -q '^CARD_PAYMENTS_KEY=.' .env; ! grep -q '^NGROK_URL=' .env; ! grep -q 'REPLACE_WITH_' .env"

echo "Restarting pm2 app (${PM2_APP}) on VPS..."
# HOSTNAME=0.0.0.0 is the key fix for the 502 error
# ORDERS_DB_PATH ensures SQLite uses absolute path in standalone mode
ssh "${SSH_ARGS[@]}" "${SSH_TARGET}" "set -euo pipefail; cd \"${VPS_PATH}\"; set -a; . ./.env; set +a; HOSTNAME=0.0.0.0 ORDERS_DB_PATH=\"${VPS_PATH}/data/orders.sqlite\" pm2 restart \"${PM2_APP}\" --update-env || HOSTNAME=0.0.0.0 ORDERS_DB_PATH=\"${VPS_PATH}/data/orders.sqlite\" pm2 start .next/standalone/server.js --name \"${PM2_APP}\" --update-env --max-memory-restart 700M"

echo "Done. Website should be live at https://puretide.ca"
