#!/usr/bin/env bash
# Деплой Дачника: сборка SPA локально → rsync бэкенда на сервер →
# composer/миграции/кэш на месте. См. docs/DEPLOY.md.
#
# Использование:
#   DEPLOY_HOST=user@server ./deploy.sh
#   DEPLOY_HOST=user@server DEPLOY_DIR=/var/www/thedachnik ./deploy.sh
set -euo pipefail

HOST="${DEPLOY_HOST:?Укажите DEPLOY_HOST=user@server}"
DIR="${DEPLOY_DIR:-/var/www/thedachnik}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
BACKEND="$ROOT/backend"

# 1. Свежая сборка SPA (пишется в thedachnik/backend/public: index.html + assets).
(cd "$ROOT/frontend" && npm ci && npm run build)

# 2. Код бэкенда: без vendor/.env/локальных баз и логов; сборка SPA (public) включена.
rsync -az --delete \
  --exclude 'vendor/' \
  --exclude '.env' \
  --exclude 'node_modules/' \
  --exclude 'storage/logs/' \
  --exclude 'storage/framework/cache/data/*' \
  --exclude 'storage/framework/sessions/*' \
  --exclude 'storage/framework/views/*' \
  --exclude 'database/database*.sqlite*' \
  --exclude 'public/hot' \
  "$BACKEND/" "$HOST:$DIR/"

# 3. На сервере: композер, миграции, кэш, права.
ssh "$HOST" "cd '$DIR' && \
  test -f .env || { echo 'Нет .env: cp deploy/env.production .env и заполните (см. docs/DEPLOY.md)'; exit 1; } && \
  composer install --no-dev --prefer-dist --no-interaction --optimize-autoloader && \
  php artisan migrate --force && \
  php artisan optimize:clear >/dev/null && \
  php artisan config:cache && php artisan route:cache && php artisan view:cache && \
  sudo chown -R www-data:www-data storage bootstrap/cache"

echo "Деплой готов: https-домен из APP_URL"
