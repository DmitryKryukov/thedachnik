/**
 * Дефис-имя сепаратора: имя, которое после трима состоит только из
 * символов набора дефисов (hyphen-minus, en dash, em dash) — любое
 * количество, вперемешку. Прочие дефисы (математический минус и т.п.)
 * и пробелы внутри не считаются: тримятся только края.
 */
export function isSeparatorName(name: string): boolean {
  const trimmed = name.trim();
  return trimmed.length > 0 && /^[-–—]+$/u.test(trimmed);
}
