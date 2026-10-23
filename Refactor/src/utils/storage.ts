import { ITask, TASK_PRIORITIES, TASK_TYPES, TaskStatus } from '../types/task';
import { ITrack } from '../types/track';
import { DEFAULT_TRACK_ID } from './tracksStorage';
import { normalizeTagList } from './tags';

export const STORAGE_KEY = 'tasks';

export function isPlainTask(data: unknown): data is Record<string, unknown> {
  return typeof data === 'object' && data !== null;
}

export function isValidTask(task: unknown): boolean {
  if (!isPlainTask(task)) return false;

  const { id, title, description, status, createdAt, type, priority, assignees, assignee, tags, archived } = task;

  const isIdValid = typeof id === 'string';
  const isTitleValid = typeof title === 'string';
  const isDescriptionValid = description === undefined || typeof description === 'string';
  const isStatusValid =
    typeof status === 'string' &&
    (Object.values(TaskStatus) as string[]).includes(status);
  const isCreatedAtValid =
    typeof createdAt === 'string' && !isNaN(new Date(createdAt).getTime());
  const isTypeValid =
    type === undefined ||
    (typeof type === 'string' &&
      (TASK_TYPES as readonly string[]).includes(type));
  const isPriorityValid =
    priority === undefined ||
    (typeof priority === 'string' &&
      (TASK_PRIORITIES as readonly string[]).includes(priority));
  // `assignees` — новый формат (массив имён). `assignee` — legacy (одно имя);
  // принимаем его для миграции задач, сохранённых до мультивыбора.
  const isAssigneesValid =
    assignees === undefined ||
    (Array.isArray(assignees) &&
      assignees.every((name) => typeof name === 'string' && Boolean(name)));
  const isLegacyAssigneeValid =
    assignee === undefined || assignee === null || typeof assignee === 'string';
  const isTagsValid =
    tags === undefined ||
    (Array.isArray(tags) && tags.every((tag) => typeof tag === 'string'));
  const isArchivedValid = archived === undefined || typeof archived === 'boolean';

  return (
    isIdValid &&
    isTitleValid &&
    isDescriptionValid &&
    isStatusValid &&
    isCreatedAtValid &&
    isTypeValid &&
    isPriorityValid &&
    isAssigneesValid &&
    isLegacyAssigneeValid &&
    isTagsValid &&
    isArchivedValid
  );
}

export function parseTask(data: Record<string, unknown>): ITask {
  const names = Array.isArray(data.assignees)
    ? (data.assignees as unknown[]).filter(
        (name): name is string => typeof name === 'string' && Boolean(name),
      )
    : [];
  const legacyAssignee =
    typeof data.assignee === 'string' && data.assignee ? data.assignee : null;
  const assignees = names.length ? names : legacyAssignee ? [legacyAssignee] : [];
  const tags = normalizeTagList(
    Array.isArray(data.tags)
      ? (data.tags as unknown[]).filter((tag): tag is string => typeof tag === 'string')
      : [],
  );

  return {
    id: data.id as string,
    title: data.title as string,
    description: (data.description as string) || '',
    status: data.status as TaskStatus,
    createdAt: new Date(data.createdAt as string),
    trackId:
      typeof data.trackId === 'string' && data.trackId
        ? data.trackId
        : DEFAULT_TRACK_ID,
    ...(typeof data.type === 'string' &&
    (TASK_TYPES as readonly string[]).includes(data.type)
      ? { type: data.type as ITask['type'] }
      : {}),
    ...(typeof data.priority === 'string' &&
    (TASK_PRIORITIES as readonly string[]).includes(data.priority)
      ? { priority: data.priority as ITask['priority'] }
      : {}),
    ...(assignees.length ? { assignees } : {}),
    ...(tags.length ? { tags } : {}),
    ...(data.archived ? { archived: true } : {}),
  };
}

export function loadTasksFromStorage(tracks: ITrack[]): ITask[] {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) return [];

  const knownTrackIds = new Set(tracks.map((track) => track.id));
  const fallbackTrackId = tracks[0]?.id ?? DEFAULT_TRACK_ID;

  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) throw new Error('Загруженные данные — не массив');

    return parsed
      .filter((task: unknown) => {
        if (!isValidTask(task)) {
          console.error('Отброшена некорректная задача:', task);
          return false;
        }
        return true;
      })
      .map((task) => {
        if (!isPlainTask(task)) throw new Error('Некорректный формат задачи');
        const parsedTask = parseTask(task);
        return knownTrackIds.has(parsedTask.trackId)
          ? parsedTask
          : { ...parsedTask, trackId: fallbackTrackId };
      });
  } catch (error) {
    console.error('Ошибка загрузки данных из localStorage:', error);
    return [];
  }
}

export function saveTasksToStorage(tasks: ITask[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(tasks));
  } catch (error) {
    console.error('Ошибка сохранения данных в localStorage:', error);
  }
}
