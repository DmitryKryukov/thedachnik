// Нормализация списка тэгов: трим, пустые отбрасываются, дубли схлопываются
// (порядок первых вхождений сохраняется) — то же правило, что при слиянии задач.
export function normalizeTagList(tags: readonly string[]): string[] {
  const result: string[] = [];
  for (const tag of tags) {
    const trimmed = tag.trim();
    if (trimmed && !result.includes(trimmed)) {
      result.push(trimmed);
    }
  }
  return result;
}

// Разбор текста поля тэгов: тэги разделяются запятыми.
export function parseTagText(text: string): string[] {
  return normalizeTagList(text.split(','));
}

// Объединение тэгов двух задач: тэги цели идут первыми, затем уникальные
// тэги драгаемой (порядок сохранён, дубли остаётся один).
export function mergeTagLists(
  target: readonly string[],
  dragged: readonly string[],
): string[] {
  return normalizeTagList([...target, ...dragged]);
}
