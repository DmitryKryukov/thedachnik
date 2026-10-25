import { type IAssignee } from '../types/assignee';
import { TYPE_COLORS } from '../types/type';

export function isValidAssignee(value: unknown): value is IAssignee {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const assignee = value as Record<string, unknown>;
  return (
    typeof assignee.id === 'string' && Boolean(assignee.id.trim()) &&
    typeof assignee.name === 'string' && Boolean(assignee.name.trim()) &&
    (assignee.color === undefined || (TYPE_COLORS as readonly unknown[]).includes(assignee.color)) &&
    (assignee.avatar === undefined || typeof assignee.avatar === 'string') &&
    [assignee.archived, assignee.separator].every(
      (flag) => flag === undefined || typeof flag === 'boolean',
    )
  );
}

export function normalizeAssignee(assignee: IAssignee): IAssignee {
  return {
    id: assignee.id,
    name: assignee.name,
    ...(assignee.color ? { color: assignee.color } : {}),
    ...(assignee.avatar ? { avatar: assignee.avatar } : {}),
    ...(assignee.archived ? { archived: true } : {}),
    // Булев флаг сохраняется как есть: false каноничен для derive-прохода
    // кодека доски, а в снимок после normalize-прохода чистки ложных
    // значений не попадают.
    ...(typeof assignee.separator === 'boolean' ? { separator: assignee.separator } : {}),
  };
}
