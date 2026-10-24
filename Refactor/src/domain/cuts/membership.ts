import { DEFAULT_TASK_TYPE, type ITask, type TaskCut } from '../../types/task';
import { CUT_NONE_KEY, cutSectionValue, tagSectionValue, assigneeSectionKey, tagSectionKey } from './keys';

// Совпадает ли задача с секцией разреза. Теги матчятся без учёта регистра
// (ключ секции — сложенное по lowercase написание).
export function matchesCut(task: ITask, cut: TaskCut, sectionKey: string): boolean {
  switch (cut) {
    case 'track':
      return task.trackId === sectionKey;
    case 'assignee': {
      const assignees = task.assignees ?? [];
      if (sectionKey === CUT_NONE_KEY) return assignees.length === 0;
      return assignees.includes(cutSectionValue(cut, sectionKey) ?? '');
    }
    case 'type': {
      // Задача не может быть без типа: в хранилище отсутствующее значение
      // означает дефолтный тип (как в TaskCard и поиске), поэтому секции
      // «Без …» в разрезе по типам нет.
      if (sectionKey === CUT_NONE_KEY) return false;
      return (task.type ?? DEFAULT_TASK_TYPE) === sectionKey;
    }
    case 'tag': {
      const tags = task.tags ?? [];
      if (sectionKey === CUT_NONE_KEY) return tags.length === 0;
      const folded = tagSectionValue(sectionKey).toLowerCase();
      return tags.some((tag) => tag.toLowerCase() === folded);
    }
  }
}

// Membership is computed once per task, without scanning every section.
export function taskSectionKeys(task: ITask, cut: TaskCut): string[] {
  switch (cut) {
    case 'track': return [task.trackId];
    case 'type': return [task.type ?? DEFAULT_TASK_TYPE];
    case 'assignee': return task.assignees?.length
      ? [...new Set(task.assignees.map(assigneeSectionKey))]
      : [CUT_NONE_KEY];
    case 'tag': return task.tags?.length
      ? [...new Set(task.tags.map(tagSectionKey))]
      : [CUT_NONE_KEY];
  }
}

