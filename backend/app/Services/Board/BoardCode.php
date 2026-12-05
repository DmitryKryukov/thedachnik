<?php

namespace App\Services\Board;

/**
 * Ключи deep links: транслит кириллицы (общая таблица tests/fixtures/translit.json,
 * та же используется JS-слагификатором frontend/src/utils/deepLink.ts),
 * код доски и ключ задачи. Код — первые три буквы транслита имени, верхний
 * регистр; если букв меньше двух — BRD. Код уникален в рамках пользователя:
 * при коллизии к нему добавляется цифра (DIZ, DIZ2, DIZ3). Ключ задачи —
 * `{код доски}-{сквозной номер задачи внутри доски}` (DES-354).
 */
class BoardCode
{
    public const FALLBACK = 'BRD';

    /** @var array<string, string> */
    private const TRANSLIT = [
        'а' => 'a', 'б' => 'b', 'в' => 'v', 'г' => 'g', 'д' => 'd', 'е' => 'e', 'ё' => 'yo',
        'ж' => 'zh', 'з' => 'z', 'и' => 'i', 'й' => 'y', 'к' => 'k', 'л' => 'l', 'м' => 'm',
        'н' => 'n', 'о' => 'o', 'п' => 'p', 'р' => 'r', 'с' => 's', 'т' => 't', 'у' => 'u',
        'ф' => 'f', 'х' => 'kh', 'ц' => 'ts', 'ч' => 'ch', 'ш' => 'sh', 'щ' => 'shch',
        'ъ' => '', 'ы' => 'y', 'ь' => '', 'э' => 'e', 'ю' => 'yu', 'я' => 'ya',
    ];

    /** Транслитерация строки в нижний регистр латиницы; ъ и ь выбрасываются. */
    public static function translit(string $value): string
    {
        return strtr(mb_strtolower($value), self::TRANSLIT);
    }

    /** Код доски из имени: первые буквы транслита, менее двух букв дают BRD. */
    public static function forName(string $name): string
    {
        $latin = preg_replace('/[^a-z]/u', '', self::translit($name)) ?? '';
        if (mb_strlen($latin) < 2) {
            return self::FALLBACK;
        }

        return strtoupper(substr($latin, 0, 3));
    }

    /**
     * Свободный код для имени доски: при коллизии добавляется цифра.
     *
     * @param  array<int, string>  $taken  Уже занятые коды пользователя.
     */
    public static function unique(string $name, array $taken): string
    {
        $base = self::forName($name);
        if (! in_array($base, $taken, true)) {
            return $base;
        }

        for ($suffix = 2; ; $suffix++) {
            $candidate = $base.$suffix;
            if (! in_array($candidate, $taken, true)) {
                return $candidate;
            }
        }
    }

    /** Ключ задачи: код доски и сквозной номер внутри неё. */
    public static function taskKey(string $code, int $number): string
    {
        return $code.'-'.$number;
    }

    /** Формат ключа (CODE-N) — регистронезависимо, для валидации эха клиента. */
    public static function isKey(string $value): bool
    {
        return (bool) preg_match('/^[A-Z]{2,3}\d*-\d+$/iu', $value);
    }
}
