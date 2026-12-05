<?php

namespace Tests\Unit;

use App\Services\Board\BoardCode;
use PHPUnit\Framework\TestCase;

/**
 * Транслит кодов досок сверяется с общими фикстурами tests/fixtures/translit.json:
 * теми же кейсами JS-слагификатор (frontend/src/utils/deepLink.ts) проверяет
 * слаги — реализации на двух языках не расходятся.
 */
class BoardCodeTest extends TestCase
{
    /** @var array<string, mixed>|null */
    private static ?array $fixtures = null;

    /** @return array<string, mixed> */
    private static function fixtures(): array
    {
        if (self::$fixtures === null) {
            $path = dirname(__DIR__, 3).'/tests/fixtures/translit.json';
            self::$fixtures = json_decode((string) file_get_contents($path), true, 512, JSON_THROW_ON_ERROR);
        }

        return self::$fixtures;
    }

    public function test_translit_table_matches_fixtures(): void
    {
        $map = self::fixtures()['map'];
        $this->assertNotEmpty($map);
        foreach ($map as $cyrillic => $latin) {
            $this->assertSame($latin, BoardCode::translit((string) $cyrillic), "транслит буквы «{$cyrillic}»");
        }
    }

    public function test_board_codes_match_fixtures(): void
    {
        foreach (self::fixtures()['codeCases'] as $case) {
            $this->assertSame($case['code'], BoardCode::forName($case['value']), "код для «{$case['value']}»");
        }
    }

    public function test_short_names_are_dropped_to_the_fallback_code(): void
    {
        $this->assertSame('BRD', BoardCode::forName('12345'));
        $this->assertSame('BRD', BoardCode::forName('Ъ'));
        $this->assertSame('BRD', BoardCode::forName(''));
    }

    public function test_unique_codes_get_numeric_suffixes(): void
    {
        $this->assertSame('DIZ', BoardCode::unique('Дизайн', []));
        $this->assertSame('DIZ', BoardCode::unique('Дизайн 2', ['PRO']));
        $this->assertSame('DIZ2', BoardCode::unique('Дизайн 3', ['DIZ']));
        $this->assertSame('DIZ3', BoardCode::unique('Дизайн 3', ['DIZ', 'DIZ2']));
    }

    public function test_task_key_format(): void
    {
        $this->assertSame('DIZ-354', BoardCode::taskKey('DIZ', 354));
        $this->assertTrue(BoardCode::isKey('DIZ-354'));
        $this->assertTrue(BoardCode::isKey('diz-354'));
        $this->assertTrue(BoardCode::isKey('DIZ2-7'));
        $this->assertFalse(BoardCode::isKey('DIZ-'));
        $this->assertFalse(BoardCode::isKey('DESIGN-3'));
        $this->assertFalse(BoardCode::isKey('DIZ-3.5'));
    }
}
