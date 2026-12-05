const FILENAME_LIMIT = 100;
const FALLBACK_FILENAME = 'Thedachnik';

// Символы, недопустимые в имени файла: управляющие (включая переводы
// строк) и Windows-зарезервированные слэши, двоеточие, звёздочка,
// вопрос, кавычка, уголки, вертикальная черта.
const ILLEGAL_CHARS = new RegExp('[\\u0000-\\u001f\\u007f\\\\/:*?"<>|]', 'gu');
const WHITESPACE = new RegExp('\\s+', 'gu');
const TRAILING_JUNK = /[. ]+$/u;

/**
 * Имя файла экспорта из заголовка задачи или имени сущности:
 * недопустимые символы заменяются пробелом, пробелы схлопываются,
 * имя обрезается до 100 символов (по код-поинтам, не суррогатам).
 * Пустое после чистки имя заменяется фолбэком экспорта доски.
 */
export function sanitizeFilename(name: string): string {
  const cleaned = name.replace(ILLEGAL_CHARS, ' ').replace(WHITESPACE, ' ').trim();
  if (!cleaned) return FALLBACK_FILENAME;
  const truncated = [...cleaned].slice(0, FILENAME_LIMIT).join('').trimEnd();
  return truncated.replace(TRAILING_JUNK, '') || FALLBACK_FILENAME;
}

// Транслит кириллицы латиницей для имён файлов полного экспорта доски.
// Многосимвольные соответствия: ж→zh, х→kh, ц→ts, ч→ch, ш→sh, щ→shch,
// ю→yu, я→ya, ё→yo; й→y, ы→y; ъ и ь выбрасываются. Регистр исходной
// буквы сохраняется (первая буква результата — заглавная).
const TRANSLIT: Record<string, string> = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'yo', ж: 'zh', з: 'z',
  и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r',
  с: 's', т: 't', у: 'u', ф: 'f', х: 'kh', ц: 'ts', ч: 'ch', ш: 'sh',
  щ: 'shch', ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya',
};
const DASH_RUN = /-+/gu;
// Отдельная (не глобальная) проверка недопустимого символа: глобальный
// ILLEGAL_CHARS.stateful при per-char тестах.
const ILLEGAL_CHAR = /[\u0000-\u001f\u007f\\/:*?"<>|]/u;

/**
 * Имя файла полного экспорта доски: название транслитерируется латиницей,
 * регистр сохраняется («Мои Задачи» → Moi-Zadachi), пробелы и прочие
 * разделители превращаются в дефисы, дефисы схлопываются, висячие
 * срезаются. Недопустимые для файловой системы символы выбрасываются.
 * Пустое после чистки имя заменяется фолбэком `Thedachnik`.
 */
export function exportBoardFileName(name: string): string {
  let latin = '';
  for (const char of name) {
    const lower = char.toLowerCase();
    const mapped = TRANSLIT[lower];
    if (mapped !== undefined) {
      latin += char === lower ? mapped : mapped.charAt(0).toUpperCase() + mapped.slice(1);
      continue;
    }
    if (ILLEGAL_CHAR.test(char)) continue;
    if (char === '-' || /\s/u.test(char)) {
      latin += '-';
      continue;
    }
    if (/[\p{L}\p{N}]/u.test(char)) latin += char;
  }
  const cleaned = latin.replace(DASH_RUN, '-').replace(/^-+|-+$/gu, '');
  if (!cleaned) return FALLBACK_FILENAME;
  const truncated = [...cleaned].slice(0, FILENAME_LIMIT).join('').replace(/-+$/u, '');
  return truncated || FALLBACK_FILENAME;
}
