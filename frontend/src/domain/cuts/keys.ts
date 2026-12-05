import type { TaskCut } from '../../types/task';

// Ключи зон скоупа выборки: карточки списка скоупа, «пузырь» и оверлей
// «вернуть в бэклог» — такие же дроп-цели, как секции разрезов (эталон
// ноябрьской сборки).
export const SELECTION_SCOPE_KEY = 'selection:scope';
export const SELECTION_BACKLOG_KEY = 'selection:backlog';

// Ключ постоянной секции «Без …» (без исполнителя / без типа / без тегов).
// Она всегда первая в наборе и всегда видима — даже пустая.
export const CUT_NONE_KEY = 'empty:';

// Ключ секции-сепаратора: линия в потоке колонок, задач не держит.
// Значения у ключа нет — дроп задач на линию ничего не делает.
export const SEPARATOR_SECTION_PREFIX = 'sep:';

const TAG_SECTION_PREFIX = 'tag:';
const TYPE_SECTION_PREFIX = 'type:';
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

export function typeSectionKey(type: string): string {
  return `${TYPE_SECTION_PREFIX}${encodeSectionValue(type.toLowerCase())}`;
}

export function typeSectionValue(key: string): string {
  return decodeSectionValue(key, TYPE_SECTION_PREFIX);
}

export function assigneeSectionKey(id: string): string {
  return `${ASSIGNEE_SECTION_PREFIX}${encodeSectionValue(id)}`;
}

export function assigneeSectionValue(key: string): string {
  return decodeSectionValue(key, ASSIGNEE_SECTION_PREFIX);
}

/** Ключ секции-сепаратора: кодирует id линии. */
export function separatorSectionKey(id: string): string {
  return `${SEPARATOR_SECTION_PREFIX}${encodeSectionValue(id)}`;
}

/** Является ли ключ секции ключом линии-сепаратора. */
export function isSeparatorSectionKey(key: string): boolean {
  return key.startsWith(SEPARATOR_SECTION_PREFIX);
}

/** Id линии из ключа секции-сепаратора. */
export function separatorSectionValue(key: string): string {
  const encoded = key.slice(SEPARATOR_SECTION_PREFIX.length);
  if (/^(?:%u[0-9a-f]{4})+$/.test(encoded)) {
    return encoded.replace(/%u([0-9a-f]{4})/g, (_unit, code: string) => String.fromCharCode(parseInt(code, 16)));
  }
  try {
    return decodeURIComponent(encoded);
  } catch {
    return key;
  }
}

export function cutSectionValue(cut: TaskCut, key: string): string | null {
  if (key === CUT_NONE_KEY || isSeparatorSectionKey(key)) return null;
  if (cut === 'tag') return tagSectionValue(key);
  if (cut === 'type') return typeSectionValue(key);
  if (cut === 'assignee') return assigneeSectionValue(key);
  return key;
}

export function canonicalSectionKey(cut: TaskCut, key: string): string {
  // Ключ линии каноничен сам по себе: значения у секции нет, сущность
  // сравнивается по id, а не по закодированному полю.
  if (key === CUT_NONE_KEY || isSeparatorSectionKey(key)) return key;
  const value = cutSectionValue(cut, key) ?? '';
  if (cut === 'tag') return tagSectionKey(value);
  if (cut === 'type') return typeSectionKey(value);
  if (cut === 'assignee') return assigneeSectionKey(value);
  return key;
}

// Равны ли ключи секций (теги и типы сравниваются без учёта регистра,
// исполнители — по id).
export function cutSectionKeysEqual(
  cut: TaskCut,
  a: string,
  b: string,
): boolean {
  return canonicalSectionKey(cut, a) === canonicalSectionKey(cut, b);
}

