<?php

use Illuminate\Foundation\Application;
use Illuminate\Http\Request;

define('LARAVEL_START', microtime(true));

// Приложение может быть смонтировано на подпуть (например /thedachnik на
// общем хостинге): чтобы роутер видел /api/user, а не /thedachnik/api/user,
// обрезаем префикс монтирования до того, как Request::capture() прочитает
// суперглобалы. Префикс выводится из SCRIPT_NAME (…/public/index.php) и для
// нестандартных конфигураций может быть задан явно переменной окружения
// APP_BASE_PATH. В корне домена блок ничего не меняет.
if (PHP_SAPI !== 'cli') {
    $scriptName = $_SERVER['SCRIPT_NAME'] ?? '';
    $envBase = getenv('APP_BASE_PATH');
    $base = is_string($envBase) && $envBase !== ''
        ? rtrim($envBase, '/')
        : (str_ends_with($scriptName, '/public/index.php')
            ? substr($scriptName, 0, -strlen('/public/index.php'))
            : '');
    $uri = $_SERVER['REQUEST_URI'] ?? '';

    // Корень подпапки — не адрес SPA: роутер собран с basename «<подпуть>/app»
    // (VITE_BASE), поэтому старые закладки на /thedachnik/ открывали пустую
    // страницу. Отправляем их на канонический адрес /thedachnik/app/; запросы
    // к API и ассетам не задеваем.
    $requestPath = parse_url($uri, PHP_URL_PATH) ?: '/';
    $requestMethod = $_SERVER['REQUEST_METHOD'] ?? 'GET';
    if ($base !== ''
        && ($requestPath === $base || $requestPath === $base.'/')
        && ($requestMethod === 'GET' || $requestMethod === 'HEAD')) {
        header('Location: '.$base.'/app/', true, 302);
        exit;
    }

    if ($base !== '' && ($uri === $base || str_starts_with($uri, $base.'/') || str_starts_with($uri, $base.'?'))) {
        $_SERVER['REQUEST_URI'] = substr($uri, strlen($base)) ?: '/';
        if (! str_starts_with($_SERVER['REQUEST_URI'], '/')) {
            $_SERVER['REQUEST_URI'] = '/'.$_SERVER['REQUEST_URI'];
        }
        // База URL вычисляется из SCRIPT_NAME: подменяем его, чтобы
        // getPathInfo() вернул путь без префикса монтирования.
        $_SERVER['SCRIPT_NAME'] = '/index.php';
        $_SERVER['PHP_SELF'] = '/index.php';
    }
}

// Determine if the application is in maintenance mode...
if (file_exists($maintenance = __DIR__.'/../storage/framework/maintenance.php')) {
    require $maintenance;
}

// Register the Composer autoloader...
require __DIR__.'/../vendor/autoload.php';

// Bootstrap Laravel and handle the request...
/** @var Application $app */
$app = require_once __DIR__.'/../bootstrap/app.php';

$app->handleRequest(Request::capture());
