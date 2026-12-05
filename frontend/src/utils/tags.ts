// Нормализация списка тэгов: трим, пустые отбрасываются, дубли схлопываются
// (порядок первых вхождений сохраняется) — то же правило, что при слиянии задач.
export function normalizeTagList(tags: readonly string[]): string[] {
  const result: string[] = [];
  const seen = new Set<string>();
  for (const tag of tags) {
    const trimmed = tag.trim();
    if (trimmed && !seen.has(trimmed)) {
      seen.add(trimmed);
      result.push(trimmed);
    }
  }
  return result;
}

// Разбор текста поля тэгов: тэги разделяются запятыми.
export function parseTagText(text: string): string[] {
  return normalizeTagList(text.split(','));
}

// Снимок всего поля, включая ещё не подтверждённый текст. Сохранение формы
// не должно зависеть от blur: хоткеи и драг шапки его не гарантируют.
export function resolveTagDraft(
  tags: readonly string[],
  input: string,
  edit: { index: number; text: string } | null = null,
): string[] {
  const committed =
    edit === null
      ? tags
      : [
          ...tags.slice(0, edit.index),
          ...parseTagText(edit.text),
          ...tags.slice(edit.index + 1),
        ];
  return normalizeTagList([...committed, ...parseTagText(input)]);
}

// Объединение тэгов двух задач: тэги цели идут первыми, затем уникальные
// тэги драгаемой (порядок сохранён, дубли остаётся один).
export function mergeTagLists(
  target: readonly string[],
  dragged: readonly string[],
): string[] {
  return normalizeTagList([...target, ...dragged]);
}
