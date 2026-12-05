import type { TranslationKey } from '../i18n/LangContext';
import {
  DEFAULT_TASK_PRIORITY,
  type ITask,
  type TaskPriority,
} from '../types/task';
import type { IAssignee } from '../types/assignee';

type Translate = (key: TranslationKey) => string;

export function matchesSearchQuery(
  task: ITask,
  query: string,
  t: Translate,
  assignees: IAssignee[] = [],
): boolean {
  const groups = query
    .split('|')
    .map((group) =>
      group
        .split('+')
        .map((term) => term.trim().toLowerCase())
        .filter(Boolean),
    )
    .filter((terms) => terms.length > 0);

  if (groups.length === 0) return true;

  const taskPriority: TaskPriority = task.priority ?? DEFAULT_TASK_PRIORITY;

  // Исполнители хранятся идентификаторами: в поиск идут имена сущностей.
  const assigneeNames = (task.assignees ?? [])
    .map((id) => assignees.find((assignee) => assignee.id === id)?.name)
    .filter(Boolean);
  const haystack = [
    task.title,
    task.description,
    ...assigneeNames,
    ...(task.tags ?? []),
    // Тип хранится строкой-именем сущности: ищем по нему без переводов.
    task.type,
    task.type ? null : t('cut.withoutType'),
    taskPriority,
    t(`priority.${taskPriority}`),
  ]
    .filter(Boolean)
    .join('\n')
    .toLowerCase();

  return groups.some((terms) =>
    terms.every((term) => haystack.includes(term)),
  );
}
