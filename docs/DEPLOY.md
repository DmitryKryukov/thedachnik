# Деплой Дачника

Стек: Nginx + PHP-FPM 8.3 + MySQL 8 + собранный SPA ( Laravel раздаёт его же с того же домена — куки-сессии и CSRF работают без CORS).

## Требования к серверу (Ubuntu 22.04/24.04)

```sh
sudo apt update
sudo apt install -y php8.3-fpm php8.3-mbstring php8.3-xml php8.3-curl php8.3-mysql php8.3-sqlite3 composer mysql-server nginx git
```

Node 20 на сервере не нужен, если сборку фронта делаем локально (так делает `deploy.sh`). Проверить PHP: `php -v` → 8.3.x.

## Первый запуск (один раз)

1. **База данных:**

   ```sh
   sudo mysql -e "CREATE DATABASE thedachnik CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci; \
     CREATE USER 'thedachnik'@'localhost' IDENTIFIED BY 'СЛОЖНЫЙ_ПАРОЛЬ'; \
     GRANT ALL ON thedachnik.* TO 'thedachnik'@'localhost';"
   ```

2. **Код:** содержимое папки `backend/` должно лежать в `/var/www/thedachnik`
   (через `deploy.sh` при первом запуске, или `git clone` + копирование
   `backend/*` в `/var/www/thedachnik`).

3. **Конфиг бэкенда** — на сервере (шаблон `.env` лежит в папке `deploy/`
   репозитория):

   ```sh
   cd /var/www/thedachnik
   cp deploy/env.production .env        # и заполните пароль БД и домен
   composer install --no-dev --prefer-dist --no-interaction --optimize-autoloader
   php artisan key:generate --force
   php artisan migrate --force
   sudo chown -R www-data:www-data storage bootstrap/cache
   ```

4. **Nginx:** скопируйте `deploy/nginx.conf` в `/etc/nginx/sites-available/thedachnik`, поправьте `server_name` и путь к сокету PHP-FPM (`php8.3-fpm.sock`), затем:

   ```sh
   sudo ln -s /etc/nginx/sites-available/thedachnik /etc/nginx/sites-enabled/
   sudo nginx -t && sudo systemctl reload nginx
   sudo certbot --nginx -d your-domain.ru    # HTTPS
   ```

5. В `.env` на сервере после выпуска HTTPS: `APP_URL=https://your-domain.ru`, затем `php artisan config:cache`.

## Обновления

```sh
DEPLOY_HOST=user@server ./deploy/deploy.sh
```

Скрипт: собирает SPA локально (`npm ci && npm run build` из `frontend` → `backend/public/app`), rsync-ит бэкенд на сервер (без `vendor/`, `.env` и локальных баз), на месте ставит композер-зависимости, гоняет миграции и пересобирает кэши. Пользователь деплоя должен уметь `sudo chown` для `storage/` и `bootstrap/cache/`.

## Что важно знать

- **Регистрация открыта** (как в приложении). Закрыть на время — в nginx:
  `location = /api/register { return 403; }`
- **Бэкапы:** `mysqldump thedachnik | gzip > ~/backups/thedachnik-$(date +%F).sql.gz` по cron.
- **Логи:** `/var/www/thedachnik/storage/logs/laravel.log`.
- **Кэш конфига:** после любых правок `.env` на сервере — `php artisan config:cache`.
- **Один origin:** фронт раздаётся тем же Nginx из `public/app`, API — `/api/*`. Никаких отдельных доменов для фронта не нужно.
- **Docker** — альтернатива, если привычнее: контейнеры nginx + php-fpm + mysql с тем же `nginx.conf`; приложение контейнеризации не требует.
