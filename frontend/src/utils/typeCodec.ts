import { type IType, TYPE_COLORS, TYPE_ICONS } from '../types/type';

export function isValidType(value: unknown): value is IType {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const type = value as Record<string, unknown>;
  return (
    typeof type.name === 'string' && Boolean(type.name.trim()) &&
    (type.color === undefined || (TYPE_COLORS as readonly unknown[]).includes(type.color)) &&
    (type.icon === undefined || (TYPE_ICONS as readonly unknown[]).includes(type.icon)) &&
    (type.id === undefined || (typeof type.id === 'string' && Boolean(type.id.trim()))) &&
    [type.archived, type.completeOnAdd, type.separator].every(
      (flag) => flag === undefined || typeof flag === 'boolean',
    )
  );
}

export function normalizeType(type: IType): IType {
  return {
    name: type.name,
    ...(type.color ? { color: type.color } : {}),
    ...(type.icon ? { icon: type.icon } : {}),
    ...(type.id ? { id: type.id } : {}),
    ...(type.completeOnAdd ? { completeOnAdd: true } : {}),
    ...(type.archived ? { archived: true } : {}),
    // Булев флаг сохраняется как есть: false каноничен для derive-прохода
    // кодека доски, а в снимок после normalize-прохода чистки ложных
    // значений не попадают.
    ...(typeof type.separator === 'boolean' ? { separator: type.separator } : {}),
  };
}