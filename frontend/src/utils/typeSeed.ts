import { TASK_TYPES, type TaskType } from '../types/task';
import type { IType } from '../types/type';

/**
 * Базовый словарь типов: сидируется одноразово — при создании чистой
 * доски и при чтении любого снимка версии 1/2 (все шесть, даже не
 * встреченные в задачах). Архивирование базового типа не откатывается
 * последующими запусками: на снимках версии 3 сид не применяется.
 * Канонические имена — русские (сущности не переводятся, как теги);
 * enum-значение остаётся в записи как источник миграции задач.
 */
export const TYPE_SEED: readonly { value: TaskType; name: string; icon: IType['icon'] }[] = [
  { value: 'new-component', name: 'Новый компонент', icon: 'new-component' },
  { value: 'improvement', name: 'Доработка', icon: 'improvement' },
  { value: 'tokens', name: 'Токены', icon: 'tokens' },
  { value: 'docs', name: 'Документация', icon: 'docs' },
  { value: 'epic', name: 'Эпик', icon: 'epic' },
  { value: 'other', name: 'Прочее', icon: 'other' },
] as const;

const SEED_VALUES: readonly string[] = TASK_TYPES;

export function seedTypes(): IType[] {
  return TYPE_SEED.map((type) => ({ name: type.name, icon: type.icon }));
}

// Карта миграции: enum-значение задачи → каноническое имя сущности.
export const LEGACY_TYPE_NAMES: ReadonlyMap<string, string> = new Map(
  TYPE_SEED.map((type) => [type.value, type.name]),
);

export function isLegacyTypeValue(value: string): boolean {
  return (SEED_VALUES as readonly string[]).includes(value);
}