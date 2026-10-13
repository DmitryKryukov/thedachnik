import { ITask, TaskStatus } from '../types/task';

export const STORAGE_KEY = 'tasks';

export function isPlainTask(data: unknown): data is Record<string, unknown> {
  return typeof data === 'object' && data !== null;
}

export function isValidTask(task: unknown): boolean {
  if (!isPlainTask(task)) return false;

  const { id, title, description, status, createdAt, dueDate } = task;

  const isIdValid = typeof id === 'string';
  const isTitleValid = typeof title === 'string';
  const isDescriptionValid = description === undefined || typeof description === 'string';
  const isStatusValid =
    typeof status === 'string' &&
    (Object.values(TaskStatus) as string[]).includes(status);
  const isCreatedAtValid =
    typeof createdAt === 'string' && !isNaN(new Date(createdAt).getTime());
  const isDueDateValid =
    dueDate === undefined ||
    typeof dueDate === 'string' ||
    (typeof dueDate === 'boolean' && !dueDate) ||
    !isNaN(new Date(dueDate as string).getTime());

  return (
    isIdValid &&
    isTitleValid &&
    isDescriptionValid &&
    isStatusValid &&
    isCreatedAtValid &&
    isDueDateValid
  );
}

export function parseTask(data: Record<string, unknown>): ITask {
  return {
    id: data.id as string,
    title: data.title as string,
    description: (data.description as string) || '',
    status: data.status as TaskStatus,
    createdAt: new Date(data.createdAt as string),
    dueDate: data.dueDate ? new Date(data.dueDate as string) : undefined,
  };
}

export function loadTasksFromStorage(): ITask[] {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) return [];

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
        return parseTask(task);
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