import type { IAssignee } from '../types/assignee';

/**
 * Базовый справочник исполнителей: сидируется одноразово — при создании
 * чистой доски и при чтении любого снимка версии 1–3 (все четверо, даже
 * не встреченные в задачах). Удаление архивной сущности не откатывается
 * последующими запусками: на снимках версии 4 сид не применяется.
 * Идентификаторы фиксированные — к ним привязаны бандл-портреты и
 * ротация аватарок (см. utils/assigneeAvatars.ts).
 */
export const ASSIGNEE_SEED: readonly { id: string; name: string; color: IAssignee['color'] }[] = [
  { id: 'asya', name: 'Ася', color: 'pink' },
  { id: 'vlad', name: 'Влад', color: 'red' },
  { id: 'olya', name: 'Оля', color: 'cyan' },
  { id: 'dima', name: 'Дима', color: 'green' },
] as const;

export const SEED_ASSIGNEE_IDS: readonly string[] = ASSIGNEE_SEED.map((assignee) => assignee.id);

export function seedAssignees(): IAssignee[] {
  return ASSIGNEE_SEED.map((assignee) => ({ id: assignee.id, name: assignee.name, color: assignee.color }));
}
