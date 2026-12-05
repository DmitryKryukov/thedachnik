// Транслит кириллицы латиницей — единая таблица для слагов deep links и имён
// файлов экспорта. Соответствует tests/fixtures/translit.json (общая фикстура
// для JS- и PHP-тестов: обе реализации сверяются с ней).
export const TRANSLIT: Record<string, string> = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'yo', ж: 'zh', з: 'z',
  и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r',
  с: 's', т: 't', у: 'u', ф: 'f', х: 'kh', ц: 'ts', ч: 'ch', ш: 'sh',
  щ: 'shch', ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya',
};

/**
 * Транслитерация строки по таблице TRANSLIT: кириллица → латиница, буквы ъ/ь
 * выбрасываются. Регистр исходной буквы сохраняется в первой букве замены
 * («Ёлка» → «Yolka»). Прочие символы передаются без изменений.
 */
export function transliterate(value: string): string {
  return Array.from(value)
    .map((char) => {
      const lower = char.toLowerCase();
      const mapped = TRANSLIT[lower];
      if (mapped === undefined) return char;
      return char === lower ? mapped : mapped.charAt(0).toUpperCase() + mapped.slice(1);
    })
    .join('');
}
