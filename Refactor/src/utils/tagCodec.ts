import { type ITag, TAG_COLORS, TAG_ICONS } from '../types/tag';

export function isValidTag(value: unknown): value is ITag {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const tag = value as Record<string, unknown>;
  return (
    typeof tag.name === 'string' && Boolean(tag.name.trim()) &&
    (tag.color === undefined || (TAG_COLORS as readonly unknown[]).includes(tag.color)) &&
    (tag.icon === undefined || (TAG_ICONS as readonly unknown[]).includes(tag.icon)) &&
    [tag.archived, tag.completeOnAdd].every(
      (flag) => flag === undefined || typeof flag === 'boolean',
    )
  );
}

export function normalizeTag(tag: ITag): ITag {
  return {
    name: tag.name,
    ...(tag.color ? { color: tag.color } : {}),
    ...(tag.icon ? { icon: tag.icon } : {}),
    ...(tag.completeOnAdd ? { completeOnAdd: true } : {}),
    ...(tag.archived ? { archived: true } : {}),
  };
}
