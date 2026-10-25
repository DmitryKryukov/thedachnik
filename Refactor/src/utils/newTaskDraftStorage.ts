import {
  TaskDraft,
  TaskPriority,
  TaskType,
  TASK_PRIORITIES,
  TASK_TYPES,
} from '../types/task';
import { normalizeTagList } from './tags';

export const NEW_TASK_DRAFT_STORAGE_KEY = 'dk_new_task_draft';

function isTaskType(value: unknown): value is TaskType {
  return typeof value === 'string' && (TASK_TYPES as readonly string[]).includes(value);
}

function isTaskPriority(value: unknown): value is TaskPriority {
  return (
    typeof value === 'string' && (TASK_PRIORITIES as readonly string[]).includes(value)
  );
}

export function loadNewTaskDraft(): TaskDraft | null {
  try {
    const raw = localStorage.getItem(NEW_TASK_DRAFT_STORAGE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) return null;
    const draft = parsed as Partial<TaskDraft> & { assignee?: unknown };
    if (typeof draft.title !== 'string') return null;
    // `assignees` — массив идентификаторов сущностей исполнителей,
    // `assignee` — legacy (одно имя); принимаем его, чтобы черновик,
    // сохранённый до мультивыбора, не потерялся.
    const ids = Array.isArray(draft.assignees)
      ? draft.assignees.filter(
          (id): id is string => typeof id === 'string' && Boolean(id),
        )
      : [];
    const legacyAssignee = typeof draft.assignee === 'string' ? draft.assignee : null;
    const tags = normalizeTagList(
      Array.isArray(draft.tags)
        ? draft.tags.filter((tag): tag is string => typeof tag === 'string')
        : [],
    );
    return {
      title: draft.title,
      description: typeof draft.description === 'string' ? draft.description : '',
      type: isTaskType(draft.type) ? draft.type : undefined,
      priority: isTaskPriority(draft.priority) ? draft.priority : undefined,
      assignees: ids.length ? ids : legacyAssignee ? [legacyAssignee] : [],
      ...(tags.length ? { tags } : {}),
      ...(typeof draft.trackId === 'string' && draft.trackId ? { trackId: draft.trackId } : {}),
    };
  } catch (error) {
    console.error('Ошибка чтения черновика новой задачи из localStorage:', error);
    return null;
  }
}

export function saveNewTaskDraft(draft: TaskDraft): void {
  try {
    localStorage.setItem(
      NEW_TASK_DRAFT_STORAGE_KEY,
      JSON.stringify({ ...draft, tags: normalizeTagList(draft.tags ?? []) }),
    );
  } catch (error) {
    console.error('Ошибка сохранения черновика новой задачи в localStorage:', error);
  }
}

export function clearNewTaskDraft(): void {
  try {
    localStorage.removeItem(NEW_TASK_DRAFT_STORAGE_KEY);
  } catch (error) {
    console.error('Ошибка удаления черновика новой задачи из localStorage:', error);
  }
}
