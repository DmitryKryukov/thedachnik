<p align="center"><a href="https://laravel.com" target="_blank"><img src="https://raw.githubusercontent.com/laravel/art/master/logo-lockup/5%20SVG/2%20CMYK/1%20Full%20Color/laravel-logolockup-cmyk-red.svg" width="400" alt="Laravel Logo"></a></p>

<p align="center">
<a href="https://github.com/laravel/framework/actions"><img src="https://github.com/laravel/framework/workflows/tests/badge.svg" alt="Build Status"></a>
<a href="https://packagist.org/packages/laravel/framework"><img src="https://img.shields.io/packagist/dt/laravel/framework" alt="Total Downloads"></a>
<a href="https://packagist.org/packages/laravel/framework"><img src="https://img.shields.io/packagist/v/laravel/framework" alt="Latest Stable Version"></a>
<a href="https://packagist.org/packages/laravel/framework"><img src="https://img.shields.io/packagist/l/laravel/framework" alt="License"></a>
</p>

## Проект «Задачник»: данные и API

Контракт документа доски — **v5** (реестр досок), как в
`app/Services/Board/BoardSerializer.php` (эталон сериализации/валидации):

- `GET /api/board` отдаёт `{version: 5, activeBoardId, boards: [...]}`;
  у доски — `id`, `name`, необязательные `color`/`icon`, ключи deep links
  (`code`, `number`, `key` вида `DIZ-2`), содержимое (`tracks`, `tasks`,
  `tags`, `types`, `assignees`) и `selections` (выборки: `id`, `name`,
  `taskIds` — упорядоченный набор задач). У задачи ключ deep links —
  необязательное `key` вида `DIZ-354` (проставляет сервер, см. ниже).
- `PUT /api/board` — replace-контракт: документ целиком, транзакционно;
  неизвестный `activeBoardId` откатывается на первую доску. Тело запроса —
  сам документ (не строка). Ответ — **200 с актуальным документом** (не 204):
  клиент обязан принять из него ключи deep links только что созданных строк.
- **Ключи deep links.** Сервер — единственный владелец `code`/`number` досок,
  `key` задач и счётчиков (`users.next_board_number`,
  `boards.next_task_number`); клиент присылает их эхом и на веру не
  принимается. Код доски — первые буквы транслита имени (`BRD` для коротких
  имён, `DIZ2` при коллизии), номера монотонны и никогда не переиспользуются.
  Существующие строки добирает ленивый бэкфилл: он выполняется в
  `GET /api/board` (один раз — на проиндексированном реестре записей нет) и
  явной командой `php artisan board:index`.
- Схема (миграции `2026_11_16_*`, `2026_12_05_000300`): таблицы `boards`,
  `selections`, `users.active_board_id`, `boards.code`/`number`/
  `next_task_number`, `tasks.key` и `board_id` у `tracks`/`tasks`/`tags`/
  `types`/`assignees`; всё скоупится по `user_id` (уникальность ключей —
  `user_id` + `code`/`key`).
- Сессия — cookie (`laravel_session`, `XSRF-TOKEN`); мутации шлют токен в
  заголовке `X-XSRF-TOKEN` (куку выдаёт `GET /api/csrf`), `GET /api/user`
  доступен без auth — токен-обмен фронта при 419. Время жизни —
  `SESSION_LIFETIME=20160` минут (2 недели простоя; окно скользящее —
  cookie обновляется каждым ответом), `SESSION_EXPIRE_ON_CLOSE=false`;
  просроченные строки `sessions` чистит штатная лотерея Laravel.
- Health-check развёртывания — `GET /up`.
- Тесты: `php artisan test` (BoardTest, BoardKeysTest, ProfileTest, AuthTest);
  пароль — произвольный текст (не цифровой код).

## About Laravel

Laravel is a web application framework with expressive, elegant syntax. We believe development must be an enjoyable and creative experience to be truly fulfilling. Laravel takes the pain out of development by easing common tasks used in many web projects, such as:

- [Simple, fast routing engine](https://laravel.com/docs/routing).
- [Powerful dependency injection container](https://laravel.com/docs/container).
- Multiple back-ends for [session](https://laravel.com/docs/session) and [cache](https://laravel.com/docs/cache) storage.
- Expressive, intuitive [database ORM](https://laravel.com/docs/eloquent).
- Database agnostic [schema migrations](https://laravel.com/docs/migrations).
- [Robust background job processing](https://laravel.com/docs/queues).
- [Real-time event broadcasting](https://laravel.com/docs/broadcasting).

Laravel is accessible, powerful, and provides tools required for large, robust applications.

## Learning Laravel

Laravel has the most extensive and thorough [documentation](https://laravel.com/docs) and video tutorial library of all modern web application frameworks, making it a breeze to get started with the framework.

In addition, [Laracasts](https://laracasts.com) contains thousands of video tutorials on a range of topics including Laravel, modern PHP, unit testing, and JavaScript. Boost your skills by digging into our comprehensive video library.

You can also watch bite-sized lessons with real-world projects on [Laravel Learn](https://laravel.com/learn), where you will be guided through building a Laravel application from scratch while learning PHP fundamentals.

## Agentic Development

Laravel's predictable structure and conventions make it ideal for AI coding agents like Claude Code, Cursor, and GitHub Copilot. Install [Laravel Boost](https://laravel.com/docs/ai) to supercharge your AI workflow:

```bash
composer require laravel/boost --dev

php artisan boost:install
```

Boost provides your agent 15+ tools and skills that help agents build Laravel applications while following best practices.

## Скиллы и конфиги агентов: что не в git и как восстановить

Артефакты агентных инструментов **не коммитятся** (см. `.gitignore` в корне):
`backend/.agents/`, `backend/.claude/`, `backend/boost.json`, `backend/.mcp.json`,
`backend/opencode.json`.

Восстановление после клонирования репозитория:

- **Laravel Boost** (правила и скиллы для агентов: `laravel-best-practices`,
  `testing-best-practices`, `deploying-to-cloud`, `infer-conventions`,
  `tailwindcss-development`) создаются заново установщиком:

  ```bash
  cd backend
  composer require laravel/boost --dev   # если пакета ещё нет в composer.json
  php artisan boost:install
  ```

  Команду можно повторять: она пересоздаёт `.agents/`, `.claude/`, `boost.json`,
  `.mcp.json`, `opencode.json` со свежими версиями скиллов.

## Contributing

Thank you for considering contributing to the Laravel framework! The contribution guide can be found in the [Laravel documentation](https://laravel.com/docs/contributions).

## Code of Conduct

In order to ensure that the Laravel community is welcoming to all, please review and abide by the [Code of Conduct](https://laravel.com/docs/contributions#code-of-conduct).

## Security Vulnerabilities

If you discover a security vulnerability within Laravel, please send an e-mail to Taylor Otwell via [taylor@laravel.com](mailto:taylor@laravel.com). All security vulnerabilities will be promptly addressed.

## License

The Laravel framework is open-sourced software licensed under the [MIT license](https://opensource.org/licenses/MIT).
