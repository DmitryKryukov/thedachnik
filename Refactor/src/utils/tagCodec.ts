import { type ITag, TAG_COLORS, TAG_ICONS } from '../types/tag';

export function isValidTag(value: unknown): value is ITag {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const tag = value as Record<string, unknown>;
  return (
    typeof tag.name === 'string' && Boolean(tag.name.trim()) &&
    (tag.color === undefined || (TAG_COLORS as readonly unknown[]).includes(tag.color)) &&
    (tag.icon === undefined || (TAG_ICONS as readonly unknown[]).includes(tag.icon)) &&
    (tag.id === undefined || (typeof tag.id === 'string' && Boolean(tag.id.trim()))) &&
    [tag.archived, tag.completeOnAdd, tag.separator].every(
      (flag) => flag === undefined || typeof flag === 'boolean',
    )
  );
}

export function normalizeTag(tag: ITag): ITag {
  return {
    name: tag.name,
    ...(tag.color ? { color: tag.color } : {}),
    ...(tag.icon ? { icon: tag.icon } : {}),
    ...(tag.id ? { id: tag.id } : {}),
    ...(tag.completeOnAdd ? { completeOnAdd: true } : {}),
    ...(tag.archived ? { archived: true } : {}),
    // Булев флаг сохраняется как есть: false каноничен для derive-прохода
    // кодека доски, а в снимок после normalize-прохода чистки ложных
    // значений не попадают.
    ...(typeof tag.separator === 'boolean' ? { separator: tag.separator } : {}),
  };
}
