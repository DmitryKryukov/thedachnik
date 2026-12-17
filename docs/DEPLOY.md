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

Скрипт: собирает SPA локально (`npm ci && npm run build` из `frontend` → `backend/public`), rsync-ит бэкенд на сервер (без `vendor/`, `.env` и локальных баз), на месте ставит композер-зависимости, гоняет миграции и пересобирает кэши. Пользователь деплоя должен уметь `sudo chown` для `storage/` и `bootstrap/cache/`.

### Деплой без SSH (через панель хостинга)

Если SSH/FTP закрыты (рег.ру, ISPmanager), всё то же самое делается через панель:

1. Локально собрать SPA (`VITE_BASE=/thedachnik/ VITE_API_BASE=/thedachnik/api
   npm run build`) и упаковать `backend/` в архив
   с исключениями `deploy.sh` (без `vendor/`, `.env`, логов и кэшей), положив
   внутрь `backend/public` (index.html + assets).
2. «Менеджер файлов» → «Ещё» → «Загрузить» (архив в домашний каталог), затем
   «Shell-клиент»: `cp -a` текущего каталога приложения в бэкап, `tar xzf
   <архив> -C <каталог> --strip-components=1`.
3. В шелле тем же порядком, что и `deploy.sh`: `php artisan migrate --force`,
   `optimize:clear`, `config:cache`, `route:cache`, `view:cache`
   (CLI PHP 8.3 здесь — `/opt/php/8.3/bin/php`).

### Обновления по SSH на общем хостинге (dmitrykryukov.ru/thedachnik)

Рабочий порядок (то, чем реально пользуемся вместо `deploy.sh` — у него sudo):

```sh
cd frontend
VITE_BASE=/thedachnik/ VITE_API_BASE=/thedachnik/api npm run build

rsync -az --delete -e ssh \
  --exclude 'vendor/' --exclude '.env' --exclude 'database/database*.sqlite*' \
  --exclude 'storage/logs/' --exclude 'storage/framework/cache/' \
  --exclude 'storage/framework/sessions/' --exclude 'storage/framework/views/' \
  --exclude 'bootstrap/cache/' --exclude 'public/hot' --exclude 'php-cgi-wrap' \
  backend/ u1659340@37.140.192.192:/var/www/u1659340/data/www/dmitrykryukov.ru/thedachnik/
```

Затем на сервере (пункты «Что важно знать»): восстановить shebang
`public/index.php`, `chmod 755 public/index.php`, `php artisan migrate --force`,
`optimize:clear` + `config:cache` + `route:cache` + `view:cache`, проверить
`curl https://dmitrykryukov.ru/thedachnik/up` → `OK`.

**Сборка только с `VITE_BASE`/`VITE_API_BASE`.** Дефолт `npm run build` — корень
домена: ассеты и API резолвятся как `/assets/…` и `/api/…` и на подпапке уходят
в корневой сайт. Хешбасты в `index.html` должны начинаться с `/thedachnik/`.

## MCP (агенты)

Порядок обновления описан с учётом [контракта MCP](MCP.md).

1. Установите зависимости из `composer.lock` и проверьте `composer audit --locked`.
   В lock-файле зафиксирован Laravel 12.77.0. Проверьте резервную копию БД.
2. На время миграции остановите запись, включая старые процессы stdio.
   Запустите `php artisan migrate --force`. Миграция восстановит треки
   `default` для старых задач без контейнера и сбросит неоднозначные журналы
   с повышением ревизии. Снимки досок сохраняются. Разверните клиент и сервер вместе.
3. Проверьте `APP_URL` с публичными схемой, хостом, портом и подпутём приложения.
   Прокси должен передавать `Authorization`, `Origin` и `MCP-Protocol-Version`.
   Маршрут `POST /mcp` доступен по HTTPS через обычный PHP-FPM/CGI.
   Для лимитов используйте общий постоянный кэш. Сохраните прежний `APP_KEY`
   для расшифровки ответов повторных запросов.
4. Перезапустите клиентов stdio с `MCP_TOKEN` в окружении и командой
   `php artisan mcp:serve --transport=stdio`. Проверьте права на ранее выданных
   токенах. Их срок не ограничен, разрешение на удаление доски, полную архивацию
   и очистку архива по умолчанию отключено. Новые токены по умолчанию дают
   только чтение на 30 дней.

## Что важно знать

- **Корневой `.htaccess` приложения — часть репозитория** (`backend/.htaccess`,
  он же корень приложения на сервере): монтирует подпуть `/thedachnik` на
  `public/`, отдаёт ассеты, гасит `app/` и запускает PHP через
  `php-cgi-wrap` (`SetHandler cgi-script`). Раньше файл жил только на сервере,
  и `rsync --delete` его стирал: запросы уходили в корневой CMS-сайт (его
  «Страница не найдена» на любой адрес `/thedachnik/…`) и выполнялись общим
  PHP 7.4 (фатал `str_ends_with`). Теперь файл доезжает вместе с кодом;
  терять его нельзя.
- **`public/index.php` обязан быть исполнимым**: `chmod 755 public/index.php`.
  rsync-обновление перезаписывает файл и сбивает бит исполнения — сайт
  отдаёт тот же молчаливый 500 «End of script output before headers», что
  и при потерянном shebang (artisan работает, лог молчит). Пересборка SPA
  (`npm run build`) создаёт файл локально без `+x`, поэтому шаг обязателен
  после каждого обновления вместе с восстановлением shebang.
- **`public/index.php` на сервере начинается со строки shebang**
  (`#!/.../php-cgi-wrap`): хостинг исполняет index.php как CGI-скрипт через
  собственный враппер `php-cgi-wrap` в корне приложения (кладёт PHP 8.3 и
  снимает `cgi.force_redirect`). Свежая сборка из репозитория этой строки не
  содержит — после каждого обновления `public/index.php` строку надо
  восстанавливать (иначе сайт отдаёт 500 «End of script output before
  headers», при этом artisan и лог молчат). `php-cgi-wrap` и сам shebang —
  серверная специфика, их деплой-скрипт не трогает.
- **Монтирование на подпуть разруливает сам `public/index.php`** (блок с
  `APP_BASE_PATH`/`SCRIPT_NAME`): приложение живёт по `/thedachnik`, а
  роутер видит `/api/user`. Если index.php затёрт чистой версией без этого
  блока, API перестаёт роутиться: `GET /thedachnik/api/user` начинает
  отдавать HTML SPA-фолбэка, а `POST /api/login` — 405. Блок хранится в
  репозитории; отдельно проверяй только shebang (пункт выше).

- **Регистрация открыта** (как в приложении). Закрыть на время — в nginx:
  `location = /api/register { return 403; }`
- **Бэкапы:** `mysqldump thedachnik | gzip > ~/backups/thedachnik-$(date +%F).sql.gz` по cron.
- **Логи:** `/var/www/thedachnik/storage/logs/laravel.log`.
- **Кэш конфига:** после любых правок `.env` на сервере — `php artisan config:cache`.
- **Устаревший `bootstrap/cache/*.php`** (packages/services/routes) от прошлых
  деплоев валит и artisan, и веб ещё до старта приложения («Class …
  ServiceProvider not found»). Если в логе такая ошибка — `rm -f
  bootstrap/cache/*.php` и пересоздать кэши.
- **Один origin:** фронт раздаётся тем же Nginx из `public`, API — `/api/*`. Никаких отдельных доменов для фронта не нужно.
- **Deep links и подпуть:** в SPA есть роутер, `basename` которого берётся из
  `BASE_URL` сборки. Для подпапки собирают с
  `VITE_BASE=/thedachnik/` + `VITE_API_BASE=/thedachnik/api`, и ссылки
  вида `/thedachnik/{boardKey}-…/{taskKey}-…` открываются напрямую:
  Laravel фолбэк отдаёт `index.html` с любого пути, а клиент резолвит
  адрес по постоянным ключам (`docs/ARCHITECTURE.md`, раздел «Deep links»).
  Канонический адрес SPA — корень подпапки (`/thedachnik/`), ассеты —
  `/thedachnik/assets/…`. Путь `/app` больше не используется и отдаёт 404.
- **Корень подпапки — это и есть SPA.** Сборка кладёт `index.html` и `assets/`
  прямо в `public`, поэтому старые ссылки на `/thedachnik/` работают без
  редиректов. На Apache-хостинге в корневом `.htaccess` стоит правило
  `RewriteRule ^app(/|$) - [R=404,L]`: без него mod_dir отвечает 301 на
  реальную папку `app/` с исходниками Laravel. При переезде на другой
  веб-сервер это правило нужно повторить (пример для nginx — `deploy/nginx.conf`).
- **Docker** — альтернатива, если привычнее: контейнеры nginx + php-fpm + mysql с тем же `nginx.conf`; приложение контейнеризации не требует.
