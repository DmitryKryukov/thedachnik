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
