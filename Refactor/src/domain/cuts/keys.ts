import type { TaskCut } from '../../types/task';

// Ключ постоянной секции «Без …» (без исполнителя / без типа / без тегов).
// Она всегда первая в наборе и всегда видима — даже пустая.
export const CUT_NONE_KEY = 'empty:';

const TAG_SECTION_PREFIX = 'tag:';
const ASSIGNEE_SECTION_PREFIX = 'assignee:';

function encodeSectionValue(value: string): string {
  try {
    return encodeURIComponent(value);
  } catch {
    // JSON permits isolated UTF-16 surrogates, which encodeURIComponent
    // rejects. Encode every code unit in this case. A normal URI encoding
    // never contains "%u", so this representation cannot collide with it.
    return value.split('').map((unit) => `%u${unit.charCodeAt(0).toString(16).padStart(4, '0')}`).join('');
  }
}

function decodeSectionValue(key: string, prefix: string): string {
  if (!key.startsWith(prefix)) return key;
  const encoded = key.slice(prefix.length);
  if (/^(?:%u[0-9a-f]{4})+$/.test(encoded)) {
    return encoded.replace(/%u([0-9a-f]{4})/g, (_unit, code: string) => String.fromCharCode(parseInt(code, 16)));
  }
  try {
    return decodeURIComponent(encoded);
  } catch {
    // Legacy callers may still supply plain, unencoded field values.
    return key;
  }
}

export function tagSectionKey(tag: string): string {
  return `${TAG_SECTION_PREFIX}${encodeSectionValue(tag.toLowerCase())}`;
}

export function tagSectionValue(key: string): string {
  return decodeSectionValue(key, TAG_SECTION_PREFIX);
}

export function assigneeSectionKey(name: string): string {
  return name === CUT_NONE_KEY || name.startsWith(ASSIGNEE_SECTION_PREFIX)
    ? `${ASSIGNEE_SECTION_PREFIX}${encodeSectionValue(name)}`
    : name;
}

export function cutSectionValue(cut: TaskCut, key: string): string | null {
  if (key === CUT_NONE_KEY) return null;
  if (cut === 'tag') return tagSectionValue(key);
  if (cut === 'assignee') return decodeSectionValue(key, ASSIGNEE_SECTION_PREFIX);
  return key;
}

export function canonicalSectionKey(cut: TaskCut, key: string): string {
  if (key === CUT_NONE_KEY) return key;
  const value = cutSectionValue(cut, key) ?? '';
  if (cut === 'tag') return tagSectionKey(value);
  if (cut === 'assignee') return assigneeSectionKey(value);
  return key;
}

// Равны ли ключи секций (теги сравниваются без учёта регистра).
export function cutSectionKeysEqual(
  cut: TaskCut,
  a: string,
  b: string,
): boolean {
  return canonicalSectionKey(cut, a) === canonicalSectionKey(cut, b);
}

