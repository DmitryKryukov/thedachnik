import { ITask, TASK_PRIORITIES, TaskStatus } from '../types/task';
import { DEFAULT_TRACK_ID } from './trackCodec';
import { normalizeTagList } from './tags';
import { isValidKey } from './deepLink';

export function isPlainTask(data: unknown): data is Record<string, unknown> {
  return typeof data === 'object' && data !== null && !Array.isArray(data);
}

export function isValidTask(task: unknown): boolean {
  if (!isPlainTask(task)) return false;

  const { id, title, description, status, createdAt, type, priority, assignees, assignee, tags, archived, trackId } = task;

  const isIdValid = typeof id === 'string' && Boolean(id.trim());
  const isTitleValid = typeof title === 'string';
  const isDescriptionValid = description === undefined || typeof description === 'string';
  const isStatusValid =
    typeof status === 'string' &&
    (Object.values(TaskStatus) as string[]).includes(status);
  const isCreatedAtValid =
    typeof createdAt === 'string' && !isNaN(new Date(createdAt).getTime());
  // Тип — имя сущности (непустая строка); сущность гарантируют доменные
  // команды и codec доски (авто-создание неизвестных значений).
  const isTypeValid = type === undefined || (typeof type === 'string' && Boolean(type.trim()));
  const isPriorityValid =
    priority === undefined ||
    (typeof priority === 'string' &&
      (TASK_PRIORITIES as readonly string[]).includes(priority));
  // `assignees` — массив идентификаторов сущностей исполнителей.
  // `assignee` — legacy (одно имя);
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
    (trackId === undefined || (typeof trackId === 'string' && Boolean(trackId.trim()))) &&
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
  const ids = Array.isArray(data.assignees)
    ? (data.assignees as unknown[]).filter(
        (id): id is string => typeof id === 'string' && Boolean(id),
      )
    : [];
  const legacyAssignee =
    typeof data.assignee === 'string' && data.assignee ? data.assignee : null;
  const assignees = ids.length ? ids : legacyAssignee ? [legacyAssignee] : [];
  const tags = normalizeTagList(
    Array.isArray(data.tags)
      ? (data.tags as unknown[]).filter((tag): tag is string => typeof tag === 'string')
      : [],
  );

  return {
    id: data.id as string,
    // Ключ deep links опционален и назначается сервером: пустое или битое
    // значение просто не переносится (URL строится только по чистому ключу).
    ...(typeof data.key === 'string' && isValidKey(data.key) ? { key: data.key } : {}),
    title: data.title as string,
    description: (data.description as string) || '',
    status: data.status as TaskStatus,
    createdAt: new Date(data.createdAt as string),
    trackId:
      typeof data.trackId === 'string' && data.trackId
        ? data.trackId
        : DEFAULT_TRACK_ID,
    ...(typeof data.type === 'string' && data.type.trim()
      ? { type: data.type }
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

