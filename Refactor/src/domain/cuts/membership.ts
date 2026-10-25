import { type ITask, type TaskCut } from '../../types/task';
import { CUT_NONE_KEY, cutSectionValue, tagSectionValue, typeSectionValue, assigneeSectionKey, tagSectionKey, typeSectionKey } from './keys';

// Совпадает ли задача с секцией разреза. Теги и типы — имена сущностей,
// матчятся без учёта регистра: ключ секции — сложенное по lowercase имя.
// Исполнители — идентификаторы сущностей: матч точный.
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
      // Тип опционален: отсутствующее значение — постоянная секция
      // «Без типа», заданное — своя секция-сущность.
      if (sectionKey === CUT_NONE_KEY) return task.type === undefined;
      const folded = typeSectionValue(sectionKey).toLowerCase();
      return task.type?.toLowerCase() === folded;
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
    case 'type': return task.type ? [typeSectionKey(task.type)] : [CUT_NONE_KEY];
    case 'assignee': return task.assignees?.length
      ? [...new Set(task.assignees.map(assigneeSectionKey))]
      : [CUT_NONE_KEY];
    case 'tag': return task.tags?.length
      ? [...new Set(task.tags.map(tagSectionKey))]
      : [CUT_NONE_KEY];
  }
}
