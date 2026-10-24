import type { TranslationKey } from '../i18n/LangContext';
import {
  DEFAULT_TASK_PRIORITY,
  type ITask,
  type TaskPriority,
} from '../types/task';

type Translate = (key: TranslationKey) => string;

export function matchesSearchQuery(
  task: ITask,
  query: string,
  t: Translate,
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

  const haystack = [
    task.title,
    task.description,
    ...(task.assignees ?? []),
    ...(task.tags ?? []),
    task.type,
    task.type ? t(`type.${task.type}`) : t('cut.withoutType'),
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
